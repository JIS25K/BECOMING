import { createApp } from './api.ts'
const port = Number(process.env.PORT || 4173)
const app = createApp({
  folder: process.env.BECOMING_DATA_DIR || '.local/private',
  origin: process.env.BECOMING_ORIGIN,
})
const address = await app.listen({ host: '127.0.0.1', port })
console.log('BECOMING  ' + address)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await app.close()
    process.exit(0)
  })
