import dotenv from 'dotenv'
import sgMail from '@sendgrid/mail'

dotenv.config()

const apiKey = process.env.SENDGRID_API_KEY
const from = process.env.SENDGRID_FROM_EMAIL
const to = process.env.CONTACT_TO_EMAIL

console.log('From:', from)
console.log('To:', to)
console.log('API key set:', Boolean(apiKey))

sgMail.setApiKey(apiKey)

try {
  const [response] = await sgMail.send({
    to,
    from,
    subject: 'Allset contact form test',
    text: 'If you receive this, SendGrid delivery is working.',
    html: '<p>If you receive this, SendGrid delivery is working.</p>',
  })
  console.log('SendGrid success. Status:', response.statusCode)
} catch (error) {
  console.error('SendGrid failed:')
  console.error(JSON.stringify(error?.response?.body || error.message, null, 2))
}
