// Lightweight, dependency-free Dither background for plain HTML pages.
// It reads options from `#dither-root` data attributes and creates a full-screen canvas.

(function () {
  const bayer8 = [
    0,48,12,60,3,51,15,63,
    32,16,44,28,35,19,47,31,
    8,56,4,52,11,59,7,55,
    40,24,36,20,43,27,39,23,
    2,50,14,62,1,49,13,61,
    34,18,46,30,33,17,45,29,
    10,58,6,54,9,57,5,53,
    42,26,38,22,41,25,37,21
  ];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  class DitherBackground {
    constructor(root, opts) {
      this.root = root;
      this.opts = Object.assign({
        waveColor: [0.5,0.5,0.5],
        disableAnimation: false,
        enableMouse: true,
        mouseRadius: 0.3,
        colorNum: 4,
        waveAmplitude: 0.3,
        waveFrequency: 3,
        waveSpeed: 0.05,
        pixelSize: 2
      }, opts);

      this.canvas = document.createElement('canvas');
      this.canvas.className = 'dither-canvas';
      this.ctx = this.canvas.getContext('2d');
      this.root.appendChild(this.canvas);

      // small buffer canvas for pixelated rendering
      this.buffer = document.createElement('canvas');
      this.bctx = this.buffer.getContext('2d');

      this.time = 0;
      this.mouse = { x: -9999, y: -9999 };
      this.running = true;

      this.handleResize = this.handleResize.bind(this);
      this.handleMove = this.handleMove.bind(this);
      this.frame = this.frame.bind(this);

      window.addEventListener('resize', this.handleResize);
      if (this.opts.enableMouse) window.addEventListener('mousemove', this.handleMove);

      this.handleResize();
      if (!this.opts.disableAnimation) this.raf = requestAnimationFrame(this.frame);
      else this.draw();
    }

    handleMove(e) {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
    }

    handleResize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.canvas.width = w;
      this.canvas.height = h;
      // buffer size chosen by pixelSize: smaller = blockier
      const ps = Math.max(1, Math.floor(this.opts.pixelSize));
      this.buffer.width = Math.max(2, Math.floor(w / ps));
      this.buffer.height = Math.max(2, Math.floor(h / ps));
    }

    fbm(x,y,t) {
      // simple layered sin-based FBM-like function (cheap)
      let v = 0;
      let amp = 1;
      let freq = this.opts.waveFrequency;
      for (let i=0;i<4;i++){
        v += amp * Math.abs(Math.sin((x*freq + y*freq*0.7) + t * this.opts.waveSpeed + (i*1.9)));
        freq *= this.opts.waveFrequency;
        amp *= this.opts.waveAmplitude;
      }
      return clamp(v / 4, 0, 1);
    }

    ditherColor(r,g,b,x,y){
      const idx = ((y%8)|0)*8 + ((x%8)|0);
      const threshold = (bayer8[idx] / 64) - 0.25; // center around zero
      const step = 1 / Math.max(1, this.opts.colorNum - 1);
      r = clamp(r + threshold * step, 0, 1);
      g = clamp(g + threshold * step, 0, 1);
      b = clamp(b + threshold * step, 0, 1);
      const rr = Math.round(r * (this.opts.colorNum - 1)) / (this.opts.colorNum - 1);
      const gg = Math.round(g * (this.opts.colorNum - 1)) / (this.opts.colorNum - 1);
      const bb = Math.round(b * (this.opts.colorNum - 1)) / (this.opts.colorNum - 1);
      return [Math.floor(rr*255), Math.floor(gg*255), Math.floor(bb*255)];
    }

    draw() {
      const bw = this.buffer.width;
      const bh = this.buffer.height;
      const image = this.bctx.createImageData(bw, bh);
      const data = image.data;
      const wc = this.opts.waveColor;
      const mx = this.mouse.x;
      const my = this.mouse.y;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      for (let y=0;y<bh;y++){
        for (let x=0;x<bw;x++){
          const px = x / bw;
          const py = y / bh * 2; // stretch Y a bit for better look
          const nx = x / bw * cw * 1;
          const ny = y / bh * ch;
          let f = this.fbm(px, py, this.time);
          if (this.opts.enableMouse && mx>=0){
            const dx = nx - mx;
            const dy = ny - my;
            const dist = Math.sqrt(dx*dx + dy*dy);
            const radius = Math.max(cw,ch) * this.opts.mouseRadius;
            const effect = clamp(0.9 - dist / radius, 0, 1);
            f = clamp(f - 0.4 * effect, 0, 1);
          }
          const r = wc[0] * f;
          const g = wc[1] * f;
          const b = wc[2] * f;
          const [rr,gg,bb] = this.ditherColor(r,g,b,x,y);
          const i = (y*bw + x)*4;
          data[i]=rr; data[i+1]=gg; data[i+2]=bb; data[i+3]=255;
        }
      }
      this.bctx.putImageData(image,0,0);
      // draw scaled up to main canvas without smoothing
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
      this.ctx.drawImage(this.buffer, 0, 0, this.canvas.width, this.canvas.height);
    }

    frame(ts){
      this.time = ts * 0.001;
      this.draw();
      if (this.running) this.raf = requestAnimationFrame(this.frame);
    }

    destroy(){
      this.running = false;
      cancelAnimationFrame(this.raf);
      window.removeEventListener('resize', this.handleResize);
      window.removeEventListener('mousemove', this.handleMove);
      if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    }
  }

  // bootstrap: read data attributes
  function parseAttrs(root){
    const get = (name, def)=>{
      const v = root.getAttribute('data-'+name);
      return v==null?def:v;
    };
    const waveColor = (get('wave-color','0.5,0.5,0.5')+'').split(',').map(Number);
    return {
      waveColor,
      disableAnimation: get('disable-animation','false')==='true',
      enableMouse: get('enable-mouse','true')==='true',
      mouseRadius: parseFloat(get('mouse-radius','0.3')),
      colorNum: parseInt(get('color-num','4'))||4,
      waveAmplitude: parseFloat(get('wave-amplitude','0.3'))||0.3,
      waveFrequency: parseFloat(get('wave-frequency','3'))||3,
      waveSpeed: parseFloat(get('wave-speed','0.05'))||0.05,
      pixelSize: parseInt(get('pixel-size','3'))||3
    };
  }

  const root = document.getElementById('dither-root');
  if (!root) return;
  const opts = parseAttrs(root);
  // create instance
  const instance = new DitherBackground(root, opts);
  // expose for debugging
  window.__dither = instance;

  // Scroll animation for brand transition from bottom to middle
  const brand = document.querySelector('.brand');
  if (brand) {
    window.addEventListener('scroll', () => {
      if (window.scrollY > 100) {
        brand.classList.add('scrolled');
      } else {
        brand.classList.remove('scrolled');
      }
    }, { passive: true });
  }

  // Tilted Card 3D Effect
  const tiltedCard = document.querySelector('.tilted-card-figure');
  const tiltedCardInner = document.querySelector('.tilted-card-inner');
  const tiltedCardImg = document.querySelector('.tilted-card-img');
  const tiltedCardOverlay = document.querySelector('.tilted-card-overlay');
  const tiltedCardCaption = document.querySelector('.tilted-card-caption');

  if (tiltedCard && tiltedCardInner) {
    let isHovering = false;
    let currentX = 0;
    let currentY = 0;
    let targetX = 0;
    let targetY = 0;

    const handleMouseMove = (e) => {
      if (!isHovering) return;

      const rect = tiltedCard.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const mouseX = e.clientX - centerX;
      const mouseY = e.clientY - centerY;

      // Calculate tilt angles (max 15 degrees)
      const maxTilt = 15;
      targetX = (mouseY / (rect.height / 2)) * maxTilt;
      targetY = (mouseX / (rect.width / 2)) * -maxTilt;
    };

    const handleMouseEnter = () => {
      isHovering = true;
      if (tiltedCardCaption) {
        tiltedCardCaption.style.opacity = '1';
      }
    };

    const handleMouseLeave = () => {
      isHovering = false;
      targetX = 0;
      targetY = 0;
      if (tiltedCardCaption) {
        tiltedCardCaption.style.opacity = '0';
      }
    };

    // Smooth animation loop
    const animate = () => {
      // Ease towards target
      currentX += (targetX - currentX) * 0.1;
      currentY += (targetY - currentY) * 0.1;

      // Apply transform
      tiltedCardInner.style.transform = `rotateX(${currentX}deg) rotateY(${currentY}deg)`;

      // Parallax effect for image and overlay
      if (tiltedCardImg) {
        const imgX = currentY * 0.02;
        const imgY = currentX * 0.02;
        tiltedCardImg.style.transform = `translateZ(0) translate(${imgX}px, ${imgY}px)`;
      }

      if (tiltedCardOverlay) {
        const overlayX = currentY * 0.05;
        const overlayY = currentX * 0.05;
        tiltedCardOverlay.style.transform = `translateZ(30px) translate(${overlayX}px, ${overlayY}px)`;
      }

      requestAnimationFrame(animate);
    };

    tiltedCard.addEventListener('mousemove', handleMouseMove);
    tiltedCard.addEventListener('mouseenter', handleMouseEnter);
    tiltedCard.addEventListener('mouseleave', handleMouseLeave);

    // Start animation loop
    animate();

    // Touch support for mobile
    let touchStartX = 0;
    let touchStartY = 0;

    const handleTouchStart = (e) => {
      const touch = e.touches[0];
      const rect = tiltedCard.getBoundingClientRect();
      touchStartX = touch.clientX - (rect.left + rect.width / 2);
      touchStartY = touch.clientY - (rect.top + rect.height / 2);
      isHovering = true;
    };

    const handleTouchMove = (e) => {
      if (!isHovering) return;
      e.preventDefault();
      const touch = e.touches[0];
      const rect = tiltedCard.getBoundingClientRect();
      const mouseX = touch.clientX - (rect.left + rect.width / 2);
      const mouseY = touch.clientY - (rect.top + rect.height / 2);

      const maxTilt = 15;
      targetX = (mouseY / (rect.height / 2)) * maxTilt;
      targetY = (mouseX / (rect.width / 2)) * -maxTilt;
    };

    const handleTouchEnd = () => {
      isHovering = false;
      targetX = 0;
      targetY = 0;
    };

    tiltedCard.addEventListener('touchstart', handleTouchStart, { passive: true });
    tiltedCard.addEventListener('touchmove', handleTouchMove, { passive: false });
    tiltedCard.addEventListener('touchend', handleTouchEnd);
  }

})();
