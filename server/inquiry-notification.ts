import nodemailer from 'nodemailer'

type InquiryNotification = {
  id: string
  name: string
  email?: string
  phone?: string
  adults: number
  children: number
  message: string
}

export async function sendInquiryNotification(inquiry: InquiryNotification) {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const password = process.env.SMTP_PASSWORD
  const port = Number(process.env.SMTP_PORT ?? 587)
  const recipient = process.env.INQUIRY_NOTIFICATION_EMAIL?.trim() || 'shaniaperez45@gmail.com'

  if (!host || !user || !password) {
    throw new Error('SMTP_HOST, SMTP_USER, and SMTP_PASSWORD must be configured.')
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid port number.')
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE?.toLowerCase() === 'true',
    auth: { user, pass: password },
  })

  await transporter.sendMail({
    from: process.env.SMTP_FROM?.trim() || user,
    to: recipient,
    replyTo: inquiry.email || undefined,
    subject: 'New Safari Inquiry - Frenzy Adventures',
    text: [
      'A new safari inquiry was submitted.',
      `Inquiry ID: ${inquiry.id}`,
      `Name: ${inquiry.name}`,
      `Email: ${inquiry.email || 'Not provided'}`,
      `Phone: ${inquiry.phone || 'Not provided'}`,
      `Adults: ${inquiry.adults}`,
      `Children: ${inquiry.children}`,
      '',
      'Safari preferences:',
      inquiry.message,
    ].join('\n'),
  })
}
