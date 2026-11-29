// Cabeceras de seguridad de todo el sitio: las mismas que «/(.*)» en vercel.json y «/*» en netlify.toml.
// En Vercel las pone la plataforma también en /api/*; en Netlify las de netlify.toml solo llegan a los archivos
// estáticos, así que el adaptador de las funciones (netlify/comun/web.mjs) las añade a cada respuesta de /api.
// tests/netlify/config.test.mjs comprueba que las tres listas dicen lo mismo.
export const SEGURIDAD = Object.freeze({
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com; font-src 'self'; connect-src 'self'; media-src 'self' blob:; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=(), screen-wake-lock=(self)',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
});
