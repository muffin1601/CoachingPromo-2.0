// Registers a few demo institutes (approved, email-verified) so the directory,
// homepage partners and institute dashboard have something to show.
//
//   node scripts/seed-demo-institutes.cjs            # create (skips ones that already exist)
//   node scripts/seed-demo-institutes.cjs --remove   # delete the demo institutes again
//
// Demo logins: <email> / DemoPass@123. Emails use example.com, so nothing is sent.
// Writes straight to the database (no emails/notifications), unlike the public form.
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Institute = require('../network/models/Institute');
const { uniqueSlug, uniqueReferralCode } = require('../network/services/institutes');
const { slugify, addDays } = require('../network/services/util');
const { getSettings } = require('../network/services/settings');

const PASSWORD = 'DemoPass@123';
const DEMOS = [
  {
    name: 'Brightpath IAS Academy (Demo)', type: 'coaching-institute', ownerName: 'Rohit Sharma', email: 'brightpath.demo@example.com', phone: '9000000001',
    city: 'Delhi', state: 'Delhi', address: '12 Old Rajinder Nagar, Near Metro Station', pincode: '110060', exams: ['UPSC', 'SSC', 'Banking'], established: 2012,
    description: 'Demo listing. Classroom and online coaching for UPSC, SSC and banking exams with weekly test series and printed study material.',
    website: 'https://example.com/brightpath', pinned: true,
  },
  {
    name: 'Green Valley Public School (Demo)', type: 'school', ownerName: 'Anita Verma', email: 'greenvalley.demo@example.com', phone: '9000000002',
    city: 'Jaipur', state: 'Rajasthan', address: '45 Vidhyadhar Nagar Sector 5', pincode: '302039', exams: ['CBSE'], established: 2001,
    description: 'Demo listing. A CBSE school from nursery to class 12 with smart classrooms, sports facilities and school uniform and stationery supply.',
    website: 'https://example.com/greenvalley',
  },
  {
    name: 'SkillUp Training Centre (Demo)', type: 'skill-centre', ownerName: 'Imran Khan', email: 'skillup.demo@example.com', phone: '9000000003',
    city: 'Lucknow', state: 'Uttar Pradesh', address: '8 Hazratganj Main Road', pincode: '226001', exams: ['Spoken English', 'Computer Basics', 'Tally'], established: 2018,
    description: 'Demo listing. Short job-oriented courses in spoken English, computer basics and accounting, with batches in the morning and evening.',
  },
];

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    if (process.argv.includes('--remove')) {
      const res = await Institute.deleteMany({ email: { $in: DEMOS.map(d => d.email) } });
      console.log(`Removed ${res.deletedCount} demo institute(s).`);
      return;
    }
    const settings = await getSettings({ fresh: true });
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const now = new Date();
    for (const { pinned, ...demo } of DEMOS) {
      if (await Institute.exists({ $or: [{ email: demo.email }, { phone: demo.phone }] })) { console.log(`SKIP ${demo.name} (already exists)`); continue; }
      const institute = await Institute.create({
        ...demo, whatsapp: demo.phone, citySlug: slugify(demo.city),
        slug: await uniqueSlug(demo.name, demo.city), referralCode: await uniqueReferralCode(),
        passwordHash, status: 'approved', emailVerified: true, emailVerifiedAt: now, approvedAt: now,
        promo: { startAt: now, endAt: addDays(now, settings.promoDays), notified: [] },
        foundingPartner: settings.foundingPartnerProgram !== false, registrationSource: 'demo-seed',
        homepage: { listed: true, pinned: Boolean(pinned), order: 0 },
      });
      console.log(`CREATED ${institute.name} -> /institute/${institute.slug}`);
    }
    console.log(`Demo login password: ${PASSWORD}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(error => { console.error(error.message); process.exit(1); });
