const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["user", "admin"], default: "user" },
  billingDetails: {
    fullName: String,
    institutionName: String,
    address: String,
    pinCode: String,
    city: String,
    state: String,
    mobile: String,
  },
  gstNumber: String,
  shippingDetails: {
    address: String,
    pinCode: String,
    city: String,
    state: String,
    mobile: String,
  },
  resetPasswordToken: String,
  resetPasswordExpire: Date,
}, { timestamps: true });


userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

userSchema.pre("save", async function () {
  // Only hash a new or changed password; re-hashing an existing hash would lock the user out.
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

const User = mongoose.model("User", userSchema);
module.exports = User;
