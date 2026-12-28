/**
 * What every WebGL drawing needs before it can start. A shader is a small program the
 * graphics card runs once for every pixel, all of them at the same time.
 */

// One triangle, large enough to cover the whole canvas.
const EVERYWHERE = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1, 0, 1);
}`

// Shader ka code graphics card ke liye taiyaar karke chalu karta hai. Code mein galti ho ya card
// use na chala paaye toh null, taaki page bina drawing ke bhi chalta rahe.
export function startShader(gl: WebGL2RenderingContext, source: string): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [kind, code] of [[gl.VERTEX_SHADER, EVERYWHERE], [gl.FRAGMENT_SHADER, source]] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  return program
}

// "#1c1c1c" ko shader ke liye 0 se 1 tak ke teen numbers mein badalta hai.
export function rgb(hex: string): number[] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
}
