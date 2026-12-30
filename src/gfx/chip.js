// Which graphics chip the browser gave us. A gaming laptop has two, and a browser often runs on the small one inside the processor; a page cannot switch it, but it can say so. Read here only, never sent anywhere.
import { TOUCH } from './pipeline.js';
export function chip(gl) {
  let n = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); n = String((e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''); } catch { /* hidden by the browser */ }
  // "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU (0x00002820) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "NVIDIA GeForce RTX 4070 Laptop GPU"
  const m = /^ANGLE \([^,]*, (.*)\)$/.exec(n); let name = m ? m[1] : n; name = name.replace(/^ANGLE Metal Renderer: /, '').replace(/ ?\(0x[0-9a-f]+\)/i, '').replace(/ ?(Direct3D|OpenGL|Vulkan|\/PCIe|vs_|, Unspecified|, or similar|D3D1).*$/i, '').replace(/\((R|TM)\)/g, '').trim();
  const big = /NVIDIA|GeForce|\bRTX\b|\bGTX\b|Quadro|Radeon (RX|Pro)|\bRX \d{3,4}|Arc \w?\d{3}|Apple/i.test(n), soft = /SwiftShader|llvmpipe|softpipe|Basic Render|Software/i.test(n), small = !big && /Intel|UHD|Iris|Radeon|Vega|AMD/i.test(n);
  return { name: soft ? 'none, the processor is drawing the picture' : name.slice(0, 60), soft, small: small && !TOUCH };
}
export const TIP = { small: 'Your browser is drawing the game on the small graphics chip inside the processor. If this computer also has a gaming graphics card, the game will run several times faster on it. In Windows, open Settings, System, Display, Graphics, choose your browser, set it to High performance, then close the browser completely and open it again.', soft: 'Your browser is drawing the game without any graphics chip. Turn on “Use graphics acceleration when available” in the browser settings, then close the browser completely and open it again.' };
