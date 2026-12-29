export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' })
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
    const message = String(body.message || '').trim()
    const imageUrl = String(body.imageUrl || '').trim()
    const time = String(body.time || body.timestamp || '21.02').trim()
    const emojiStyle = String(body.emojiStyle || 'apple').trim()

    const rawStatus = body.status && typeof body.status === 'object' ? body.status : {}
    const carrierName = String(rawStatus.carrierName || 'INDOSAT').trim()
    const batteryPercentage = Math.min(100, Math.max(0, Number(rawStatus.batteryPercentage ?? 88)))
    const signalStrength = Math.min(4, Math.max(0, Number(rawStatus.signalStrength ?? 4)))
    const wifi = Boolean(rawStatus.wifi ?? true)

    if (!message && !imageUrl) {
      return res.status(400).json({ error: 'Pesan atau URL gambar wajib diisi.' })
    }

    const params = new URLSearchParams({
      message,
      time,
      timestamp: time,
      carrierName,
      batteryPercentage: String(batteryPercentage),
      signalStrength: String(signalStrength),
      wifi: String(wifi),
      emojiStyle
    })

    if (imageUrl) {
      params.set('imageUrl', imageUrl)
    }

    const upstreamUrl = `https://brat.siputzx.my.id/v2/iphone-quoted?${params.toString()}`
    const upstreamRes = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'Accept': 'image/*,application/json'
      }
    })

    if (!upstreamRes.ok) {
      const errText = await upstreamRes.text().catch(() => '')
      return res.status(upstreamRes.status).json({
        error: `Upstream API error (${upstreamRes.status})`,
        detail: errText.slice(0, 200)
      })
    }

    const contentType = upstreamRes.headers.get('content-type') || ''

    if (contentType.includes('application/json')) {
      const data = await upstreamRes.json().catch(() => ({}))
      const resultUrl = data.url || data.result?.url || data.result || data.image
      if (typeof resultUrl === 'string' && resultUrl.startsWith('http')) {
        const imgRes = await fetch(resultUrl)
        if (!imgRes.ok) {
          return res.status(502).json({ error: 'Gagal mengambil gambar dari URL hasil API.' })
        }
        const buf = Buffer.from(await imgRes.arrayBuffer())
        res.setHeader('Content-Type', imgRes.headers.get('content-type') || 'image/png')
        res.setHeader('Cache-Control', 'no-store')
        return res.status(200).send(buf)
      }
      return res.status(502).json({ error: 'Respons JSON API tidak memuat gambar yang valid.' })
    }

    const arrayBuffer = await upstreamRes.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    if (!buffer.byteLength) {
      return res.status(502).json({ error: 'Respons gambar kosong dari API.' })
    }

    res.setHeader('Content-Type', contentType || 'image/png')
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).send(buffer)
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' })
  }
}