require("dotenv").config();
const fs = require("fs");
const csv = require("csv-parser");
const { SendMailClient } = require("zeptomail");

// Setup ZeptoMail client
const client = new SendMailClient({
  url: process.env.ZEPTO_API_URL,
  token: process.env.ZEPTO_TOKEN,
});

// Config
const FROM_EMAIL = process.env.FROM_EMAIL;
const FROM_NAME = process.env.FROM_NAME;

const BATCH_SIZE = parseInt(process.env.BATCH_SIZE) || 50;
const DELAY_MS = parseInt(process.env.DELAY_MS) || 2000;
const MAX_RETRIES = parseInt(process.env.MAX_RETRIES) || 3;

// Counters
let total = 0;
let success = 0;
let failed = 0;

// Sleep helper
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * ✅ Read CSV + Remove duplicates + Normalize emails
 */
function readCSV(filePath) {
  return new Promise((resolve) => {
    const allEmails = [];
    const emailSet = new Set();

    fs.createReadStream(filePath)
      .pipe(csv())
      .on("data", (row) => {
        if (row.email) {
          const email = row.email.trim().toLowerCase();
          allEmails.push(email);
          emailSet.add(email); // removes duplicates
        }
      })
      .on("end", () => {
        console.log(`📊 Total emails in CSV: ${allEmails.length}`);
        console.log(`🧹 Unique emails: ${emailSet.size}`);
        console.log(`♻️ Duplicates removed: ${allEmails.length - emailSet.size}`);

        resolve(Array.from(emailSet));
      });
  });
}

/**
 * 📧 Email Content
 */
const EMAIL_HTML = `
<p>Dear Sir/Madam,</p>

<p>
This is to inform you that due to scheduled server maintenance (for Region-1,2,3), all services will be temporarily unavailable on Saturday, 18 April 2026 during the following time slots:
</p>

<p>
<strong>09:00 AM to 11:00 AM</strong><br/>
<strong>03:00 PM to 05:00 PM</strong>
</p>

<p>
We regret any inconvenience caused and appreciate your understanding.
</p>

<p>
Thank you for your support and cooperation.
</p>

<p>
Team CORS<br/>
Geodetic and Research Branch<br/>
SURVEY OF INDIA
</p>

<p style="color: red;">
<strong>This is a system-generated email, please do not reply to this email.</strong>
</p>
`;

// const EMAIL_HTML = `
// <p>Hello, this is test</p>`;

/**
 * 📤 Send single email with retry
 */
async function sendEmail(email, attempt = 1) {
  try {
    await client.sendMail({
      from: {
        address: FROM_EMAIL,
        name: FROM_NAME,
      },
      to: [
        {
          email_address: {
            address: email,
          },
        },
      ],
      subject:
        "Maintenance work at CORS Control Center on 18 April 2026 - Regarding",
      htmlbody: EMAIL_HTML,
    });

    success++;
    console.log(`✅ Sent: ${email}`);
  } catch (err) {
    console.log(`❌ Failed: ${email} (Attempt ${attempt})`);

    if (attempt < MAX_RETRIES) {
      await sleep(1000 * attempt); // exponential backoff
      return sendEmail(email, attempt + 1);
    } else {
      failed++;
    }
  }
}

/**
 * 📦 Send batch
 */
async function sendBatch(batch) {
  for (const email of batch) {
    await sendEmail(email);
  }
}

/**
 * 🚀 Main function
 */
async function main() {
  console.log("📥 Reading CSV...");
  const emails = await readCSV("emails.csv");

  total = emails.length;
  console.log(`📊 Final unique emails to send: ${total}`);

  for (let i = 0; i < emails.length; i += BATCH_SIZE) {
    const batch = emails.slice(i, i + BATCH_SIZE);

    console.log(`\n🚀 Sending batch ${i / BATCH_SIZE + 1}`);

    await sendBatch(batch);

    console.log(
      `📈 Progress: ${success + failed}/${total} | ✅ ${success} | ❌ ${failed}`
    );

    if (i + BATCH_SIZE < emails.length) {
      console.log(`⏳ Waiting ${DELAY_MS}ms...`);
      await sleep(DELAY_MS);
    }
  }

  console.log("\n🎉 Done!");
  console.log(`📊 Total Processed: ${total}`);
  console.log(`✅ Success: ${success}`);
  console.log(`❌ Failed: ${failed}`);
}

main();
