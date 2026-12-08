import qrcode from 'qrcode-generator'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import type { FastifyInstance } from 'fastify'

function privateV4(address: string) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)
}
export function wifiAddress(requested = process.env.BECOMING_WIFI_IP) {
  const interfaces = networkInterfaces()
  const local = Object.entries(interfaces).flatMap(([name, entries]) =>
    (entries || [])
      .filter((e) => !e.internal && e.family === 'IPv4' && privateV4(e.address))
      .map((e) => ({ name, address: e.address })),
  )
  if (requested && local.some((i) => i.address === requested)) return requested
  const wifi = local.find((i) => ['en0', 'wlan0', 'Wi-Fi'].includes(i.name))
  if (!requested && (wifi || local.length === 1)) return (wifi || local[0]).address
  throw Error('Wi-Fi의 사설 IPv4 주소를 BECOMING_WIFI_IP로 지정해 주세요.')
}
export function phoneAccess(address: string, port: number) {
  if (!privateV4(address) || !port) throw Error('Wi-Fi 주소와 포트를 확인해 주세요.')
  const origin = 'http://' + address + ':' + port
  const joinPath = '/join/' + randomBytes(16).toString('hex')
  const grant = randomBytes(32).toString('hex')
  const qr = qrcode(0, 'M')
  qr.addData(origin + joinPath)
  qr.make()
  return {
    address,
    origin,
    url: origin + joinPath,
    qr: qr.createDataURL(5, 20),
    listen(app: FastifyInstance) {
      const server = createServer((req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        if ('http://' + req.headers.host !== origin) {
          res.writeHead(403)
          res.end()
          return
        }
        if (req.method === 'GET' && req.url === joinPath) {
          res.writeHead(303, {
            'Set-Cookie':
              'phone_access=' + grant + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400',
            Location: '/sprints.html#device-test',
          })
          res.end()
          return
        }
        if (!(req.headers.cookie || '').split(/;\s*/).includes('phone_access=' + grant)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('컴퓨터 대시보드의 휴대폰 접속 링크로 열어 주세요.')
          return
        }
        app.routing(req, res)
      })
      return new Promise<typeof server>((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, address, () => resolve(server))
      })
    },
  }
}
