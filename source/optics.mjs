const vertexSource = `
attribute vec2 corner;
varying vec2 place;
void main() {
  place = vec2((corner.x + 1.0) * .5, (1.0 - corner.y) * .5);
  gl_Position = vec4(corner, 0.0, 1.0);
}
`;

const fragmentSource = `
precision mediump float;
varying vec2 place;
uniform sampler2D field;

vec3 moon(vec2 point) {
  vec2 d = (point - vec2(.34, .27)) * vec2(.92, .73);
  float glow = exp(-2.35 * dot(d, d));
  float band = 1.0 - smoothstep(0.0, .80, abs(.78 * point.x + .52 * point.y - .53));
  return vec3(.933, .951, .974) + glow * vec3(.030, .027, .021)
    + band * vec3(.023, .020, .015);
}

void main() {
  vec3 water = texture2D(field, place).rgb - vec3(128.0 / 255.0);
  vec2 slope = water.rg * 3.85;
  vec3 normal = normalize(vec3(-slope, 1.0));
  vec3 color = moon(clamp(place + slope * .031, 0.0, 1.0));
  float direction = dot(normal.xy, vec2(-.58, -.81));
  float fall = max(0.0, -direction);
  color = mix(color, vec3(.72, .827, .922), .80 * fall / (1.0 + .5 * fall));
  color = mix(color, vec3(1.0), clamp(max(0.0, direction) * .85, 0.0, .72));
  float gleam = pow(max(0.0, dot(normal, vec3(-.25, -.31, .917))), 26.0);
  color += vec3(.093, .099, .110) * gleam * smoothstep(.018, .22, length(slope));
  color -= max(0.0, -water.b) * vec3(.079, .054, .025);
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function shader(gl, type, text) {
  const part = gl.createShader(type);
  if (!part) throw new Error('Water shader unavailable');
  gl.shaderSource(part, text);
  gl.compileShader(part);
  if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) {
    gl.deleteShader(part);
    throw new Error('Water shader failed to compile');
  }
  return part;
}

function makeProgram(gl) {
  let vertex, fragment, program;
  try {
    vertex = shader(gl, gl.VERTEX_SHADER, vertexSource);
    fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    program = gl.createProgram();
    if (!program) throw new Error('Water program unavailable');
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Water program failed to link');
    return program;
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  }
}

function measure(field, consume) {
  const {surface, cols, rows} = field;
  for (let y = 0; y < rows; y++) {
    const row = y * cols;
    const above = Math.max(0, y - 1) * cols;
    const below = Math.min(rows - 1, y + 1) * cols;
    for (let x = 0; x < cols; x++) {
      const offset = row + x;
      const dx = surface[row + Math.min(cols - 1, x + 1)] - surface[row + Math.max(0, x - 1)];
      const dy = surface[below + x] - surface[above + x];
      consume(offset, x / (cols - 1), y / (rows - 1), dx, dy, surface[offset]);
    }
  }
}

function webglPainter(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  let program, triangle, texture;
  let pixels, cols, rows;

  function dispose() {
    if (texture) gl.deleteTexture(texture);
    if (triangle) gl.deleteBuffer(triangle);
    if (program) gl.deleteProgram(program);
  }

  try {
    program = makeProgram(gl);
    triangle = gl.createBuffer();
    texture = gl.createTexture();
    if (!triangle || !texture) throw new Error('Water buffers unavailable');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const location = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, 'field'), 0);
  } catch (error) {
    dispose();
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }

  return {
    mode: 'webgl',
    paint(water) {
      if (cols !== water.cols || rows !== water.rows) {
        ({cols, rows} = water);
        pixels = new Uint8ClampedArray(cols * rows * 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      measure(water, (offset, x, y, dx, dy, height) => {
        const k = offset * 4;
        pixels[k] = 128 + 158 * dx;
        pixels[k + 1] = 128 + 158 * dy;
        pixels[k + 2] = 128 + 87 * height;
        pixels[k + 3] = 255;
      });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      dispose();
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function canvasPainter(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const buffer = canvas.ownerDocument.createElement('canvas');
  const brush = buffer.getContext('2d', { alpha: false });
  if (!ctx || !brush) return null;
  let image;
  return {
    mode: 'canvas2d',
    paint(water) {
      if (!image || image.width !== water.cols || image.height !== water.rows) {
        buffer.width = water.cols;
        buffer.height = water.rows;
        image = brush.createImageData(water.cols, water.rows);
      }
      const pixels = image.data;
      measure(water, (offset, x, y, dx, dy, height) => {
        const glow = Math.exp(-2.35 * (((x - .34) * .92) ** 2 + ((y - .27) * .73) ** 2));
        const p = Math.min(1, Math.abs(.78 * x + .52 * y - .53) / .8);
        const band = 1 - p * p * (3 - 2 * p);
        const light = (.58 * dx + .81 * dy) * 1.48;
        const dark = Math.min(.72, Math.max(0, -light));
        const silver = Math.min(.82, Math.max(0, light));
        const trough = Math.max(0, -height);
        const k = offset * 4;
        pixels[k] = (238 + glow * 7.65 + band * 5.87) * (1 - dark) + 160 * dark + 13 * silver - 6 * trough;
        pixels[k + 1] = (242.5 + glow * 6.88 + band * 5.10) * (1 - dark) + 193 * dark + 11 * silver - 4 * trough;
        pixels[k + 2] = (248.4 + glow * 5.35 + band * 3.83) * (1 - dark) + 223 * dark + 6 * silver - 2 * trough;
        pixels[k + 3] = 255;
      });
      brush.putImageData(image, 0, 0);
      ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    },
    dispose() { buffer.width = buffer.height = 1; },
  };
}

export function createPainter(canvas, mode) {
  return mode === 'webgl' ? webglPainter(canvas) : canvasPainter(canvas);
}
