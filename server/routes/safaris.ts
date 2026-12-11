import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { safariCategories } from '../../shared/safaris.js'
import { requireDatabase } from '../http.js'
import { SafariModel, type Safari } from '../models/Safari.js'

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(safariCategories).optional(),
  destination: z.string().trim().min(1).max(80).optional(),
  durationMin: z.coerce.number().int().min(1).max(100).optional(),
  durationMax: z.coerce.number().int().min(1).max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(24),
}).refine(
  ({ durationMin, durationMax }) => durationMin === undefined || durationMax === undefined || durationMin <= durationMax,
  { message: 'Minimum duration must not exceed maximum duration.', path: ['durationMax'] },
)

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function asSafariCard(safari: Safari & { _id?: unknown }) {
  const images = safari.images ?? []
  const coverImage = images.find((image) => image.isCover) ?? images[0]
  const destinations = safari.destinations ?? []
  const hasLocalDetails = Boolean(safari.summary || safari.itinerary?.length || safari.pricingTiers?.length)

  return {
    slug: safari.slug,
    title: safari.title,
    days: safari.daysLabel,
    place: destinations.join(', '),
    image: coverImage?.url ?? '',
    imageAlt: coverImage?.altText ?? safari.title,
    category: safari.category,
    price: safari.priceDisplay,
    url: hasLocalDetails ? `/safaris/${safari.slug}` : safari.externalUrl ?? `/safaris/${safari.slug}`,
    featured: safari.isFeatured,
  }
}

export const safarisRouter = Router()

safarisRouter.get('/filters', async (_req: Request, res: Response) => {
  if (!requireDatabase(res)) return

  const destinations = await SafariModel.distinct('destinations', { status: 'published' })

  res.json({
    data: {
      categories: safariCategories,
      destinations: destinations.filter((destination): destination is string => typeof destination === 'string').sort(),
    },
  })
})

safarisRouter.get('/', async (req: Request, res: Response) => {
  if (!requireDatabase(res)) return

  const parsed = listQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'INVALID_QUERY', message: 'One or more safari filters are invalid.', details: parsed.error.issues },
    })
    return
  }

  const { q, category, destination, durationMin, durationMax, featured, page, limit } = parsed.data
  const filter: {
    status: 'published'
    category?: Safari['category']
    destinations?: { $regex: string; $options: 'i' }
    durationDays?: { $gte?: number; $lte?: number }
    isFeatured?: boolean
    $or?: (
      | { title: RegExp }
      | { slug: RegExp }
      | { destinations: RegExp }
      | { summary: RegExp }
      | { daysLabel: RegExp }
      | { category: RegExp }
    )[]
  } = { status: 'published' }

  if (category) filter.category = category
  if (destination) filter.destinations = { $regex: escapeRegex(destination), $options: 'i' }
  if (durationMin !== undefined || durationMax !== undefined) {
    filter.durationDays = {
      ...(durationMin !== undefined ? { $gte: durationMin } : {}),
      ...(durationMax !== undefined ? { $lte: durationMax } : {}),
    }
  }
  if (featured) filter.isFeatured = featured === 'true'
  if (q) {
    const expression = new RegExp(escapeRegex(q), 'i')
    filter.$or = [
      { title: expression },
      { slug: expression },
      { destinations: expression },
      { summary: expression },
      { daysLabel: expression },
      { category: expression },
    ]
  }

  const [safaris, total] = await Promise.all([
    SafariModel.find(filter).sort({ sortOrder: 1, title: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    SafariModel.countDocuments(filter),
  ])

  res.json({
    data: safaris.map((safari) => asSafariCard(safari as Safari & { _id?: unknown })),
    pagination: { total, page, pageSize: limit, totalPages: Math.ceil(total / limit) },
  })
})

safarisRouter.get('/:slug', async (req: Request, res: Response) => {
  if (!requireDatabase(res)) return

  const safari = await SafariModel.findOne({ slug: req.params.slug, status: 'published' }).lean()
  if (!safari) {
    res.status(404).json({ error: { code: 'SAFARI_NOT_FOUND', message: 'Safari not found.' } })
    return
  }

  res.json({
    data: {
      ...asSafariCard(safari as Safari & { _id?: unknown }),
      summary: safari.summary ?? '',
      images: (safari.images ?? []).sort((left, right) => left.sortOrder - right.sortOrder),
      itinerary: safari.itinerary ?? [],
      inclusions: safari.inclusions ?? [],
      exclusions: safari.exclusions ?? [],
      pricingTiers: safari.pricingTiers ?? [],
      pricingOptions: safari.pricingOptions ?? [],
      externalUrl: safari.externalUrl ?? '',
      priceAmount: safari.priceAmount,
      currency: safari.currency,
    },
  })
})
