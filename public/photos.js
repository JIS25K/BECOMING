function canvas(width, height) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  const ctx = el.getContext('2d');
  ctx.fillStyle = '#f4f2ee';
  ctx.fillRect(0, 0, width, height);
  return { el, ctx };
}
function load(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          '이미지를 열 수 없습니다. JPG, PNG 또는 WebP 사진을 사용해 주세요.',
        ),
      );
    img.src = src;
  });
}
export async function photo(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('JPG, PNG, WebP 사진을 올려 주세요.');
  if (file.size > 24 * 1024 * 1024)
    throw new Error('한 장에 24MB 이하인 사진을 올려 주세요.');
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const scale = Math.min(1, 896 / Math.max(img.width, img.height));
    const { el, ctx } = canvas(
      Math.max(1, Math.round(img.width * scale)),
      Math.max(1, Math.round(img.height * scale)),
    );
    ctx.drawImage(img, 0, 0, el.width, el.height);
    return { name: file.name, src: el.toDataURL('image/jpeg', 0.8) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function contactSheet(photos) {
  const imgs = await Promise.all(photos.map((p) => load(p.src)));
  const cols = Math.ceil(Math.sqrt(imgs.length));
  const rows = Math.ceil(imgs.length / cols);
  const cell = Math.min(600, Math.floor(1800 / Math.max(cols, rows)));
  const { el, ctx } = canvas(cols * cell, rows * cell);
  imgs.forEach((img, i) => {
    const size = Math.min((cell - 8) / img.width, (cell - 8) / img.height);
    const w = img.width * size,
      h = img.height * size;
    ctx.drawImage(
      img,
      (i % cols) * cell + (cell - w) / 2,
      Math.floor(i / cols) * cell + (cell - h) / 2,
      w,
      h,
    );
  });
  return el.toDataURL('image/jpeg', 0.82).split(',')[1];
}

export async function labeledBoard(photos) {
  const imgs = await Promise.all(photos.map((p) => load(p.src)));
  const cols = Math.min(3, imgs.length);
  const width = 384,
    height = 440;
  const { el, ctx } = canvas(
    cols * width,
    Math.ceil(imgs.length / cols) * height,
  );
  imgs.forEach((img, i) => {
    const x = (i % cols) * width,
      y = Math.floor(i / cols) * height;
    const scale = Math.min((width - 8) / img.width, (height - 46) / img.height);
    const w = img.width * scale,
      h = img.height * scale;
    ctx.drawImage(
      img,
      x + (width - w) / 2,
      y + 42 + (height - 44 - h) / 2,
      w,
      h,
    );
    ctx.fillStyle = '#222';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(photos[i].id, x + 12, y + 32);
  });
  return el.toDataURL('image/jpeg', 0.84).split(',')[1];
}
