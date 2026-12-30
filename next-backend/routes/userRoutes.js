const express = require("express");
const router = express.Router();
const User = require("../models/user");
const jwt = require("jsonwebtoken");
const { protect } = require("../middleware/authMiddleware");

const crypto = require("crypto");
const rateLimit = require("../network/services/rateLimit");
const { scrub } = require("../network/services/util");
const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: "30d",
  });
};

// Password guessing and bulk sign-ups. Many people can share one office address.
const limited = (key, max) => rateLimit({ key: `user-${key}`, windowMs: 15 * 60 * 1000, max, message: "Too many attempts. Please try again in a few minutes." });
// Objects here would reach MongoDB as query operators.
const textOnly = (...fields) => (req, res, next) => (fields.every((field) => typeof req.body?.[field] === "string") ? next() : res.status(400).json({ message: "Please fill in all required fields" }));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sessionPayload = (user, token) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  billingDetails: user.billingDetails,
  shippingDetails: user.shippingDetails,
  gstNumber: user.gstNumber,
  token,
});

// @desc    Update the signed-in user's name and email
// @route   PUT /api/users/profile
// @access  Private
router.put("/profile", protect, async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  if (!name || name.length > 100) return res.status(400).json({ message: "Please enter your name (up to 100 characters)" });
  if (!EMAIL_RE.test(email) || email.length > 160) return res.status(400).json({ message: "Please enter a valid email address" });
  try {
    const taken = await User.findOne({ _id: { $ne: req.user._id }, email: new RegExp(`^${escapeRegex(email)}$`, "i") }).select("_id");
    if (taken) return res.status(409).json({ message: "Another account already uses this email" });
    const user = await User.findById(req.user._id);
    user.name = name;
    user.email = email;
    await user.save();
    res.json(sessionPayload(user, generateToken(user._id)));
  } catch (error) {
    res.status(500).json({ message: "Could not update your profile" });
  }
});

// @desc    Change the signed-in user's password (current password required)
// @route   PUT /api/users/password
// @access  Private
router.put("/password", protect, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof newPassword !== "string" || newPassword.length < MIN_PASSWORD) return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD} characters` });
  try {
    const user = await User.findById(req.user._id);
    if (typeof currentPassword !== "string" || !(await user.matchPassword(currentPassword))) return res.status(401).json({ message: "Your current password is incorrect" });
    user.password = newPassword;
    await user.save();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ message: "Could not change your password" });
  }
});

// @desc    Register a new user
// @route   POST /api/users/register
// @access  Public
router.post("/register", limited("register", 20), textOnly("email", "password"), async (req, res) => {
  try {
    const { 
      name, email, password, 
      billingDetails, gstNumber, shippingDetails 
    } = req.body;

    const userExists = await User.findOne({ email });

    if (userExists) {
      return res.status(400).json({ message: "User already exists" });
    }

    const user = await User.create({ 
      name, email, password, 
      billingDetails, gstNumber, shippingDetails 
    });

    if (user) {
      res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        billingDetails: user.billingDetails,
        shippingDetails: user.shippingDetails,
        gstNumber: user.gstNumber,
        token: generateToken(user._id),
      });

    } else {
      res.status(400).json({ message: "Invalid user data" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Auth user & get token
// @route   POST /api/users/login
// @access  Public
router.post("/login", limited("login", 30), textOnly("email", "password"), async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });

    if (user && (await user.matchPassword(password))) {
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        billingDetails: user.billingDetails,
        shippingDetails: user.shippingDetails,
        gstNumber: user.gstNumber,
        token: generateToken(user._id),
      });

    } else {
      res.status(401).json({ message: "Invalid email or password" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Forgot password
// @route   POST /api/users/forgotpassword
// @access  Public
router.post("/forgotpassword", limited("forgot", 10), textOnly("email"), async (req, res) => {
  const { email } = req.body;
  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(20).toString("hex");

    // Hash token and set to resetPasswordToken field
    user.resetPasswordToken = crypto
      .createHash("sha256")
      .update(resetToken)
      .digest("hex");

    // Set expire
    user.resetPasswordExpire = Date.now() + 10 * 60 * 1000; // 10 minutes

    await user.save();

    // Create reset url
    const frontendUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get("host")}`;
    const resetUrl = `${frontendUrl}/resetpassword/${resetToken}`;

    const message = `You are receiving this email because you (or someone else) has requested the reset of a password. Please make a PUT request to: \n\n ${resetUrl}`;


    try {
      await resend.emails.send({
        from: process.env.EMAIL_FROM,
        to: user.email,
        subject: "Password reset token",
        text: message,
      });

      res.status(200).json({ success: true, data: "Email sent" });
    } catch (err) {
      console.error("Password reset email failed:", scrub(err.message));
      user.resetPasswordToken = undefined;
      user.resetPasswordExpire = undefined;

      await user.save();

      return res.status(500).json({ message: "Email could not be sent" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Reset password
// @route   PUT /api/users/resetpassword/:resettoken
// @access  Public
router.post("/resetpassword/:resettoken", limited("reset", 20), textOnly("password"), async (req, res) => {
  const resetPasswordToken = crypto
    .createHash("sha256")
    .update(req.params.resettoken)
    .digest("hex");

  try {
    const user = await User.findOne({
      resetPasswordToken,
      resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ message: "Invalid token" });
    }

    // Set new password
    user.password = req.body.password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;

    await user.save();

    res.status(201).json({
      success: true,
      data: "Password reset success",
      token: generateToken(user._id),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


// @desc    Get user profile
// @route   GET /api/users/profile
// @access  Private
router.get("/profile", protect, async (req, res) => {
  const user = await User.findById(req.user._id);
  if (user) {
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      billingDetails: user.billingDetails,
      shippingDetails: user.shippingDetails,
      gstNumber: user.gstNumber,
    });

  } else {
    res.status(404).json({ message: "User not found" });
  }
});

module.exports = router;
