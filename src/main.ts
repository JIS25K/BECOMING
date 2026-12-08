import { createApp } from './api.ts'
import { phoneAccess, wifiAddress } from './phone.ts'
const port = Number(process.env.PORT || 4173)
const phone = process.argv.includes('--phone') ? phoneAccess(wifiAddress(), port) : undefined
const app = createApp({
  folder: process.env.BECOMING_DATA_DIR || '.local/private',
  origin: process.env.BECOMING_ORIGIN,
  phone,
})
const address = await app.listen({ host: '127.0.0.1', port })
console.log('BECOMING  ' + address)
let wifi: import('node:http').Server | undefined
try {
  wifi = await phone?.listen(app)
} catch (err) {
  await app.close()
  throw err
}
if (phone) console.log('휴대폰 접속  ' + phone.url)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    wifi?.close()
    await app.close()
    process.exit(0)
  })
