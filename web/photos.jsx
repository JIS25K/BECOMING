import { clientId } from '../public/client-id.js'
import React, { useEffect, useRef, useState } from 'react'

export async function photoEntry(file) {
  const url = URL.createObjectURL(file)
  const item = { id: clientId(), file, url, crop: false, x: 50, y: 50, error: '' }
  try {
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error()
    const img = new Image()
    img.src = url
    await img.decode()
    if (img.naturalWidth * img.naturalHeight > 48_000_000) throw Error()
    item.img = img
  } catch {
    item.error = '이 파일을 읽지 못했어요. JPEG, PNG, WebP 사진으로 교체해 주세요.'
  }
  return item
}
export async function photoBlob(item) {
  if (!item.crop) return item.file
  const img = item.img,
    side = Math.min(img.naturalWidth, img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(side, 1600)
  canvas
    .getContext('2d')
    .drawImage(
      img,
      ((img.naturalWidth - side) * item.x) / 100,
      ((img.naturalHeight - side) * item.y) / 100,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error('사진을 자르지 못했어요.'))),
      'image/jpeg',
      0.9,
    ),
  )
}
export function PendingPhotos({ items, setItems, disabled }) {
  const replace = useRef(null),
    [target, setTarget] = useState(null)
  function edit(id, update) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...update } : i)))
  }
  async function change(file) {
    if (!file) return
    const entry = await photoEntry(file)
    setItems((list) =>
      list.map((i) => {
        if (i.id !== target) return i
        URL.revokeObjectURL(i.url)
        return entry
      }),
    )
  }
  return (
    <div className="pending">
      <input
        aria-label="교체할 파일"
        ref={replace}
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          void change(e.target.files[0])
          e.target.value = ''
        }}
      />
      {items.map((item) => (
        <article key={item.id} className="pending-item">
          {item.img && (
            <img
              alt={item.file.name + ' 미리보기'}
              style={{
                objectFit: item.crop ? 'cover' : 'contain',
                objectPosition: item.x + '% ' + item.y + '%',
              }}
              src={item.url}
            />
          )}
          <div>
            <b>{item.file.name}</b>
            {item.error && <p role="alert">{item.error}</p>}
            <div className="tools">
              {item.img && (
                <button disabled={disabled} onClick={() => edit(item.id, { crop: !item.crop })}>
                  {item.crop ? '자르기 해제' : '정사각형 자르기'}
                </button>
              )}
              <button
                disabled={disabled}
                onClick={() => {
                  setTarget(item.id)
                  replace.current.click()
                }}
              >
                교체
              </button>
              <button
                disabled={disabled}
                onClick={() => {
                  setItems((list) => list.filter((i) => i.id !== item.id))
                  URL.revokeObjectURL(item.url)
                }}
              >
                빼기
              </button>
            </div>
            {item.crop && (
              <label>
                자르기 위치{' '}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={item.img.naturalWidth > item.img.naturalHeight ? item.x : item.y}
                  onChange={(e) => edit(item.id, { x: +e.target.value, y: +e.target.value })}
                />
              </label>
            )}
          </div>
        </article>
      ))}
    </div>
  )
}
