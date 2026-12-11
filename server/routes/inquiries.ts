import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { requireDatabase } from '../http.js'
import { InquiryModel } from '../models/Inquiry.js'
import { sendInquiryNotification } from '../inquiry-notification.js'

const inquirySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).optional(),
    phone: z.string().trim().min(7).max(32).optional(),
    safariSlug: z.string().trim().max(120).optional(),
    travelMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
    adults: z.number().int().min(1).max(20).default(1),
    children: z.number().int().min(0).max(20).default(0),
    message: z.string().trim().min(5).max(2000),
    consentToContact: z.literal(true),
  })
  .refine((inquiry) => inquiry.email || inquiry.phone, {
    message: 'Provide an email address or phone number.',
    path: ['email'],
  })

export const inquiriesRouter = Router()

inquiriesRouter.post('/', async (req: Request, res: Response) => {
  if (!requireDatabase(res)) return

  const parsed = inquirySchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_INQUIRY', message: 'Please check the inquiry details and try again.', details: parsed.error.issues },
    })
    return
  }

  const inquiry = await InquiryModel.create(parsed.data)
  let notificationSent = false
  try {
    await sendInquiryNotification({
      id: inquiry.id,
      name: inquiry.name,
      email: inquiry.email ?? undefined,
      phone: inquiry.phone ?? undefined,
      adults: inquiry.adults,
      children: inquiry.children,
      message: inquiry.message,
    })
    notificationSent = true
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'Unknown email delivery error'
    console.error(`Inquiry notification email failed for inquiry ${inquiry.id}: ${reason}`)
  }

  res.status(201).json({
    data: { id: inquiry.id, status: inquiry.status, notificationSent },
  })
})
