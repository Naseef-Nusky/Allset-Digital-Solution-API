import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import sgMail from '@sendgrid/mail'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY
const SENDGRID_FROM_EMAIL = process.env.SENDGRID_FROM_EMAIL
const SENDGRID_FROM_NAME = process.env.SENDGRID_FROM_NAME?.trim() || ''
const CONTACT_TO_EMAIL =
  process.env.CONTACT_TO_EMAIL || 'contact@allsetdigitalsolutions.com'

function parseEmailList(value) {
  return String(value || '')
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean)
}

const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:5174'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

if (SENDGRID_API_KEY) {
  sgMail.setApiKey(SENDGRID_API_KEY)
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        callback(null, true)
        return
      }

      callback(new Error('Not allowed by CORS'))
    },
  }),
)
app.use(express.json({ limit: '32kb' }))

function validateContact(body) {
  const errors = {}

  if (!body?.name?.trim()) {
    errors.name = 'Please enter your name.'
  }

  if (!body?.email?.trim()) {
    errors.email = 'Please enter your email address.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    errors.email = 'Please enter a valid email address.'
  }

  if (!body?.phone?.trim()) {
    errors.phone = 'Please enter your phone number.'
  }

  if (!body?.message?.trim()) {
    errors.message = 'Please tell us what you need.'
  }

  return errors
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function buildContactEmail({
  sourceLabel,
  trimmedName,
  trimmedEmail,
  trimmedPhone,
  trimmedMessage,
}) {
  const subject = `Quote request from ${trimmedName}`

  const text = [
    'You received a new quote request from your website.',
    '',
    `Source: ${sourceLabel}`,
    `Name: ${trimmedName}`,
    `Email: ${trimmedEmail}`,
    `Phone: ${trimmedPhone}`,
    '',
    'Message:',
    trimmedMessage,
    '',
    'Reply directly to this email to respond to the customer.',
  ].join('\n')

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
          <tr>
            <td align="center">
              <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
                <tr>
                  <td style="background:#002147;padding:20px 24px;">
                    <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;">New quote request</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:24px;">
                    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">You received a new enquiry from <strong>${escapeHtml(sourceLabel)}</strong>.</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;line-height:1.6;">
                      <tr><td style="padding:8px 0;border-bottom:1px solid #f1f5f9;"><strong>Name</strong></td><td style="padding:8px 0;border-bottom:1px solid #f1f5f9;">${escapeHtml(trimmedName)}</td></tr>
                      <tr><td style="padding:8px 0;border-bottom:1px solid #f1f5f9;"><strong>Email</strong></td><td style="padding:8px 0;border-bottom:1px solid #f1f5f9;"><a href="mailto:${escapeHtml(trimmedEmail)}" style="color:#059669;text-decoration:none;">${escapeHtml(trimmedEmail)}</a></td></tr>
                      <tr><td style="padding:8px 0;border-bottom:1px solid #f1f5f9;"><strong>Phone</strong></td><td style="padding:8px 0;border-bottom:1px solid #f1f5f9;">${escapeHtml(trimmedPhone)}</td></tr>
                    </table>
                    <p style="margin:20px 0 8px;font-size:14px;font-weight:700;">Message</p>
                    <p style="margin:0;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(trimmedMessage)}</p>
                    <p style="margin:20px 0 0;font-size:13px;color:#64748b;">Reply to this email to contact ${escapeHtml(trimmedName)} directly.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `

  return { subject, text, html }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    sendgridConfigured: Boolean(SENDGRID_API_KEY && SENDGRID_FROM_EMAIL),
    contactTo: parseEmailList(CONTACT_TO_EMAIL),
    templateVersion: 2,
  })
})

app.post('/api/contact', async (req, res) => {
  const validationErrors = validateContact(req.body)

  if (Object.keys(validationErrors).length > 0) {
    return res.status(400).json({
      success: false,
      errors: validationErrors,
    })
  }

  if (!SENDGRID_API_KEY || !SENDGRID_FROM_EMAIL) {
    console.error('SendGrid is not configured. Set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL.')
    return res.status(503).json({
      success: false,
      message: 'Email service is not configured. Please try again later.',
    })
  }

  const { name, email, phone, message, source } = req.body
  const toRecipients = parseEmailList(CONTACT_TO_EMAIL)

  if (toRecipients.length === 0) {
    return res.status(503).json({
      success: false,
      message: 'Email service is not configured. Please try again later.',
    })
  }

  if (
    toRecipients.length === 1 &&
    toRecipients[0].toLowerCase() === SENDGRID_FROM_EMAIL.toLowerCase()
  ) {
    console.warn(
      'CONTACT_TO_EMAIL matches SENDGRID_FROM_EMAIL. Some inboxes hide or spam self-sent mail. Use a different inbox address for CONTACT_TO_EMAIL.',
    )
  }

  const trimmedName = name.trim()
  const trimmedEmail = email.trim()
  const trimmedPhone = phone.trim()
  const trimmedMessage = message.trim()
  const sourceLabel = source?.trim() || 'Website'

  const { subject, text, html } = buildContactEmail({
    sourceLabel,
    trimmedName,
    trimmedEmail,
    trimmedPhone,
    trimmedMessage,
  })

  try {
    const [response] = await sgMail.send({
      to: toRecipients,
      from: SENDGRID_FROM_NAME
        ? { email: SENDGRID_FROM_EMAIL, name: SENDGRID_FROM_NAME }
        : SENDGRID_FROM_EMAIL,
      replyTo: {
        email: trimmedEmail,
        name: trimmedName,
      },
      subject,
      text,
      html,
      categories: ['contact-form'],
      mailSettings: {
        bypassListManagement: { enable: true },
        footer: { enable: false },
        sandboxMode: { enable: false },
      },
      trackingSettings: {
        clickTracking: { enable: false, enableText: false },
        openTracking: { enable: false },
        subscriptionTracking: { enable: false },
      },
    })

    console.log(
      'Email sent:',
      response.headers['x-message-id'],
      'to',
      toRecipients.join(', '),
    )

    return res.json({ success: true })
  } catch (error) {
    console.error('SendGrid error:', error?.response?.body || error)
    return res.status(500).json({
      success: false,
      message: 'Failed to send your message. Please try again or call us directly.',
    })
  }
})

app.listen(PORT, () => {
  console.log(`Contact API listening on http://localhost:${PORT}`)
})
