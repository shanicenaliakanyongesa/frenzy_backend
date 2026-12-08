import cors from 'cors'
import express, { type ErrorRequestHandler } from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { destinationsRouter } from './routes/destinations.js'
import { inquiriesRouter } from './routes/inquiries.js'
import { safarisRouter } from './routes/safaris.js'

export function createApp() {
  const app = express()
  const allowedOrigins = (process.env.CORS_ORIGINS ?? 'https://frenzy-backend-21wj.onrender.com')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({ origin: allowedOrigins }))
  app.use(express.json({ limit: '32kb' }))

  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1
    res.status(connected ? 200 : 503).json({
      status: connected ? 'ok' : 'unavailable',
      database: connected ? 'connected' : 'disconnected',
    })
  })

  app.use('/api/safaris', safarisRouter)
  app.use('/api/destinations', destinationsRouter)
  app.use(
    '/api/inquiries',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 5,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Too many inquiry submissions. Please try again later.' },
        })
      },
    }),
    inquiriesRouter,
  )

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } })
  })

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    console.error('API request failed:', error)
    if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
      res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must contain valid JSON.' } })
      return
    }

    if (typeof error === 'object' && error !== null && 'status' in error && error.status === 413) {
      res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the allowed size.' } })
      return
    }

    if (error instanceof mongoose.Error.ValidationError) {
      res.status(400).json({ error: { code: 'INVALID_DATA', message: 'Submitted data is invalid.' } })
      return
    }

    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' } })
  }
  app.use(errorHandler)

  return app
}
