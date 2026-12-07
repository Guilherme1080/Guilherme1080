// Prepara fotos para enviar ao banco: reduz o tamanho mantendo o texto legível.
export interface Anexo {
  mime: string
  nome: string
  base64: string
  previa: string // data URL para mostrar na tela
  tamanho: number
}

const MAX_LADO = 1600
const MAX_PDF = 4 * 1024 * 1024

function lerComoDataURL(f: Blob): Promise<string> {
  return new Promise((ok, erro) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => erro(new Error('Não foi possível ler o arquivo'))
    r.readAsDataURL(f)
  })
}

function carregarImagem(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, erro) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.onerror = () => erro(new Error('Formato de imagem não suportado. Tire um print ou use JPG/PNG.'))
    img.src = url
  })
}

export async function prepararAnexo(f: File): Promise<Anexo> {
  if (f.type === 'application/pdf') {
    if (f.size > MAX_PDF) throw new Error('PDF grande demais (máximo 4 MB)')
    const url = await lerComoDataURL(f)
    return { mime: 'application/pdf', nome: f.name, base64: url.split(',')[1], previa: url, tamanho: f.size }
  }
  if (!f.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) {
    throw new Error('Envie uma foto (JPG/PNG) ou PDF')
  }
  const original = await lerComoDataURL(f)
  const img = await carregarImagem(original)
  const escala = Math.min(1, MAX_LADO / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * escala))
  const h = Math.max(1, Math.round(img.naturalHeight * escala))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não foi possível processar a imagem')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  let qualidade = 0.78
  let url = canvas.toDataURL('image/jpeg', qualidade)
  while (url.length > 1_100_000 && qualidade > 0.4) {
    qualidade -= 0.12
    url = canvas.toDataURL('image/jpeg', qualidade)
  }
  const base64 = url.split(',')[1]
  return { mime: 'image/jpeg', nome: f.name.replace(/\.[^.]+$/, '') + '.jpg', base64, previa: url, tamanho: Math.round((base64.length * 3) / 4) }
}

/** Abre um arquivo base64 (vindo do banco) em nova aba / download. */
export function abrirBase64(mime: string, base64: string, nome = 'arquivo') {
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener'
  if (mime === 'application/pdf') a.download = nome.endsWith('.pdf') ? nome : nome + '.pdf'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
