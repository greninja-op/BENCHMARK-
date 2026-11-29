function escapeAttribute(value) {
  return value.replace(/[&<>"]/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'
  })[character]);
}

async function fallbackScript(element) {
  let poster = '';
  if (element.dataset.poster) {
    try {
      const response = await fetch(element.dataset.poster, {signal:AbortSignal.timeout(5000)});
      if (response.ok) {
        const blob = await response.blob();
        poster = await new Promise(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        });
      }
    } catch {}
  }
  return '<script>(' + showGraphicsFallback.toString() + ')(' + JSON.stringify(poster) + ')</script>';
}

function showGraphicsFallback(poster) {
  window.addEventListener('error', event => {
    if (!/WebGL|GPU rendering/i.test(event.message || '') || document.querySelector('[data-graphics-error]')) return;
    const fallback = document.createElement('aside');
    fallback.dataset.graphicsError = '';
    fallback.setAttribute('role','status');
    fallback.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;justify-items:center;gap:16px;padding:16px;text-align:center;background:#f4f2ec;color:#222;font:500 15px/1.4 system-ui;';
    const message = document.createElement('p');
    message.textContent = 'This preview needs WebGL. Try a browser with hardware acceleration to view the interactive scene.';
    message.style.cssText = 'margin:0;max-width:42ch;';
    if (poster) {
      const image = document.createElement('img');
      image.src = poster;
      image.alt = 'Submission preview';
      image.style.cssText = 'max-width:100%;max-height:65vh;object-fit:contain;border-radius:6px;';
      fallback.append(image);
    }
    fallback.append(message);
    (document.body || document.documentElement).append(fallback);
  });
}

export async function loadFrame(element) {
  try {
    const url = new URL(element.dataset.inline, window.location.href);
    const response = await fetch(url, {signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Preview unavailable');
    let content = await response.text();
    if (!element.isConnected) return;
    const folder = new URL('.',url);
    if (url.origin === 'https://cdn.jsdelivr.net' && url.pathname.startsWith('/gh/')) {
      // Committed website builds can reference assets from their deployment root.
      const page = new DOMParser().parseFromString(content,'text/html');
      for (const node of page.querySelectorAll('script[src], link[href], img[src], source[src], video[src], audio[src]')) {
        const attribute = node.tagName === 'LINK' ? 'href' : 'src';
        const path = node.getAttribute(attribute);
        if (/^\/(?!\/)/.test(path)) node.setAttribute(attribute,new URL(path.slice(1),folder).href);
      }
      content = '<!doctype html>' + page.documentElement.outerHTML;
    }
    const base = escapeAttribute(folder.href);
    const policy = '<meta http-equiv="Content-Security-Policy" content="form-action \'none\'; object-src \'none\'">';
    const fallback = url.origin === location.origin ? await fallbackScript(element) : '';
    const head = '<head>' + policy + '<base href="' + base + '">' + fallback;
    element.srcdoc = /<head[^>]*>/i.test(content) ? content.replace(/<head[^>]*>/i, head) : head + '</head>' + content;
  } catch {
    if (element.isConnected) element.replaceWith(Object.assign(document.createElement('p'),{
      className:'empty',
      textContent:'The static preview could not load. Open the source to inspect this submission.'
    }));
  }
}

for (const frame of document.querySelectorAll('iframe[data-standalone]')) loadFrame(frame);
