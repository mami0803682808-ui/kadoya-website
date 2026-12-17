/* Native swipe/snap, gentle fabric sway, and dated notice expiry (JST). */
(() => {
  document.querySelectorAll('[data-news-expires]').forEach(el => {
    if (Date.now() >= Date.parse(el.dataset.newsExpires)) el.hidden = true;
  });
  document.querySelectorAll('[data-news-expired-label]').forEach(el => {
    if (Date.now() >= Date.parse(el.dataset.newsExpiredLabel)) el.hidden = false;
  });
  const root = document.getElementById('news');
  if (!root) return;
  // The three former homepage detail anchors resolve to their permanent article URLs.
  const legacy = {
    '#news-reservation': '/news/2027-new-year-reservations/',
    '#news-dessert': '/news/2027-shiratama-ice/',
    '#news-price': '/news/2027-price-revision/'
  };
  if (Object.prototype.hasOwnProperty.call(legacy, location.hash)) {
    location.replace(legacy[location.hash]);
    return;
  }
  const track = root.querySelector('.news-track');
  const controls = root.querySelector('.news-controls');
  const dots = controls.querySelector('.news-dots');
  const prev = controls.querySelector('.news-prev');
  const next = controls.querySelector('.news-next');
  const panels = [...track.querySelectorAll('.news-panel:not([hidden])')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!panels.length) { root.querySelector('.news-rail').hidden = true; controls.hidden = true; return; }
  function position(panel) {
    return Math.max(0, Math.min(track.scrollWidth - track.clientWidth, panel.offsetLeft - panels[0].offsetLeft));
  }
  function current() {
    return panels.reduce((best, el, i) => Math.abs(position(el) - track.scrollLeft) < Math.abs(position(panels[best]) - track.scrollLeft) ? i : best, 0);
  }
  function move(i) {
    track.scrollTo({left:position(panels[Math.max(0,Math.min(i,panels.length-1))]),behavior:reduced.matches?'instant':'smooth'});
  }
  function update() {
    const max = track.scrollWidth-track.clientWidth;
    controls.hidden = max < 2;
    const selected = current();
    prev.disabled = track.scrollLeft < 2;
    next.disabled = track.scrollLeft > max-2;
    [...dots.children].forEach((button,i) => {
      button.hidden = i > 0 && Math.abs(position(panels[i])-position(panels[i-1])) < 2;
      button.setAttribute('aria-current',i===selected?'true':'false');
    });
  }
  panels.forEach((panel,i)=>{
    const dot=document.createElement('button');
    dot.type='button';dot.setAttribute('aria-label',i+1+'件目のお知らせ');dot.setAttribute('aria-controls','news-track');
    dot.addEventListener('click',()=>move(i));dots.append(dot);
  });
  prev.addEventListener('click',()=>move(current()-1));
  next.addEventListener('click',()=>move(current()+1));
  let last=track.scrollLeft,frame=0,settle;
  track.addEventListener('scroll',()=>{
    if (!frame) frame=requestAnimationFrame(()=>{
      const delta=track.scrollLeft-last;
      last=track.scrollLeft;
      track.style.setProperty('--news-sway',reduced.matches?'0deg':Math.max(-2.1,Math.min(2.1,-delta*.19))+'deg');
      update();frame=0;
    });
    clearTimeout(settle);
    settle=setTimeout(()=>track.style.setProperty('--news-sway','0deg'),120);
  },{passive:true});
  window.addEventListener('resize',update,{passive:true});
  track.addEventListener('keydown',e=>{
    if(e.target!==track)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();move(current()+(e.key==='ArrowRight'?1:-1));
    }
  });
  update();
})();
