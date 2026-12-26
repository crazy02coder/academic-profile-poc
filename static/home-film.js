window.HomeFilm = (() => {
  const captions = [
    ["Konu","Bir konuyla başlar."],
    ["Yayınlar","Yayınları birçok kaynaktan toplar, tekrarları birleştirir."],
    ["Akademisyen","Kim, ne çalışmış, bir bakışta."],
    ["Üniversite","Fakülteden derse kadar üniversiteler."],
    ["Sanayi","Üniversite ile sanayi arasındaki bağlar."],
    ["Eşleşme","Doğru danışmanı, ortağı ve hakemi bulur."],
    ["Tez ve literatür","Literatürü tarar, tezinizdeki eksikleri gösterir."],
    ["Akademik İz",""]
  ];
  const query = "tıbbi görüntülerde yapay zekâ";
  function html() {
    return `<section class="iz-film">
      <div class="iz-message"><h1>Akademinin izini tek yerden sürün</h1><p>Akademisyenleri, üniversiteleri, firmaları ve aralarındaki bağları görün.</p></div>
      <span class="iz-reader">Bir konu üzerinden yayınları, araştırmacıları ve ortak projeleri keşfedin. Danışman ve hakem bulun, literatürü tarayın ve tezinizi kontrol edin.</span>
      <div class="iz-screen" aria-hidden="true">
        <svg class="iz-still" viewBox="0 0 500 380">
          <g fill="#0e365d" stroke="#6491bc"><rect x="155" y="69" width="182" height="218" rx="14" transform="rotate(-12 250 190)"/><rect x="164" y="76" width="182" height="218" rx="14" transform="rotate(10 250 190)"/></g>
          <path d="M20 206 Q76 72 246 183 T480 162" fill="none" stroke="#83f6ff" stroke-width="3"/>
          <g fill="#b8faff"><circle cx="66" cy="150" r="7"/><circle cx="433" cy="229" r="7"/></g>
          <rect x="158" y="80" width="184" height="220" rx="14" fill="#e2f5ff"/>
          <circle cx="250" cy="133" r="21" fill="#13518a"/><path d="M211 184Q250 127 289 184" fill="#13518a"/>
          <path d="M190 212H310M190 235H310M190 258H264" stroke="#5682a8" stroke-width="8"/>
        </svg>
        <div class="iz-caption iz-static">Konudan yayına, araştırmacıdan proje ortağına</div>
        <div class="iz-overlays"><div class="iz-query">${icon("search")}<span></span></div>
        ${["Yayın|Ders|Tez|Proje","Fakülte|Bölüm|Ders planı","Ortak proje|Patent|İş ilanı","Danışman|Proje ortağı|Hakem|Ekip"].map((set,i)=>`<div class="iz-names iz-set${i}">${set.split("|").map(t=>`<span>${t}</span>`).join("")}</div>`).join("")}
        ${captions.map(([title,text])=>`<div class="iz-caption"><strong>${title}</strong>${text}</div>`).join("")}</div>
      </div>
      <div class="iz-controls" hidden><div>${captions.map(()=>"<i></i>").join("")}</div><button type="button">Duraklat</button></div>
    </section>`;
  }

  function build(T, screen, resources) {
    const own = resource => (resources.add(resource),resource);
    const renderer = own(new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"}));
    const canvas=renderer.domElement;
    canvas.setAttribute("aria-hidden","true");
    screen.prepend(canvas);
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(41,1,.1,60);
    scene.fog=new T.FogExp2(0x082445,.041);
    scene.add(new T.HemisphereLight(0xd5f4ff,0x346ba4,2));
    const sun=new T.DirectionalLight(0xffffff,2.2);
    sun.position.set(5,9,6);
    scene.add(sun);
    const light=new T.PointLight(0x45edff,16,9);
    scene.add(light);
    const group = parent => {const g=new T.Group();parent.add(g);return g;};
    const acts=captions.map(()=>group(scene));
    const cube=own(new T.BoxGeometry()), ball=own(new T.SphereGeometry(1,24,16));
    const metal=color=>own(new T.MeshStandardMaterial({color,metalness:.38,roughness:.29}));
    const steel=metal(0x4585b6),white=metal(0xeafaff),ink=metal(0x153e69);
    const lit=own(new T.MeshBasicMaterial({color:0x83faff,fog:false}));
    const glass=own(new T.MeshPhysicalMaterial({color:0x3174aa,transparent:true,opacity:.64,roughness:.18,metalness:.35}));
    function mesh(g,geo,mat,x,y,z,w,h=w,d=w) {
      const m=new T.Mesh(geo,mat);
      m.position.set(x,y,z);m.scale.set(w,h,d);g.add(m);return m;
    }
    const box=(g,...args)=>mesh(g,cube,...args);
    const dot=(g,...args)=>mesh(g,ball,...args);
    const temp=new T.Object3D();
    function batch(g,geometry,material,n,place) {
      const m=own(new T.InstancedMesh(geometry,material,n));
      m.frustumCulled=false;g.add(m);
      const update=t=>{
        for(let i=0;i<n;i++){
          const [x,y,z,w,h=w,d=w,ry=0,rz=0]=place(i,t);
          temp.position.set(x,y,z);temp.scale.set(w,h,d);temp.rotation.set(0,ry,rz);
          temp.updateMatrix();m.setMatrixAt(i,temp.matrix);
        }
        m.instanceMatrix.needsUpdate=true;
      };
      update(0);return update;
    }
    const vec=(x,y,z)=>new T.Vector3(x,y,z);
    function link(g,a,b,r=.016,mat=lit) {
      const m=box(g,mat,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,r,r,a.distanceTo(b));
      m.lookAt(b);return m;
    }
    const ease=x=>T.MathUtils.smoothstep(x,0,1);
    const tau=Math.PI*2;
    // Search field and the depth stack of matching records.
    box(acts[0],glass,0,0,0,7.1,1.14,.14);
    box(acts[0],lit,0,-.57,0,7.1,.02,.14);
    const pages=batch(acts[1],cube,steel,208,(i,t)=>{
      const a=i*tau/26, r=1.5+ease(t*2)*(1.45+i%7*.22);
      return [r*Math.cos(a),r*.66*Math.sin(a),-Math.floor(i/26)*1.1,.56,.78,.026,a+.5,a];
    });
    const matches=batch(acts[1],cube,white,6,(i,t)=>{
      const x=(i-2.5)*(1-ease((t-.25)*1.75));
      return [x,Math.abs(x)*.17,1-i*.064,1.32,1.82,.05,x*.23,-x*.16];
    });
    function portrait(g) {
      box(g,glass,0,0,0,2.45,2.94,.15);
      dot(g,white,0,.48,.19,.44);
      dot(g,steel,0,-.55,.2,.86,.5,.32);
      box(g,lit,0,-1.21,.12,1.55,.048,.04);
    }
    portrait(acts[2]);
    const orbit=batch(acts[2],cube,white,4,(i,t)=>{
      const s=ease(t*2.6),x=(i%2?1:-1)*s;
      return [x*2.48,(i<2?1:-1)*s,1-s,.86,1.1,.05,x*.45,-x*.13];
    });
    function building(g,x,y,w,h,factory=false){
      const b=group(g);b.position.set(x,y,0);
      box(b,ink,0,0,0,w,h,1.45);
      box(b,white,0,h/2,0,w+.15,.1,1.58);
      batch(b,cube,factory?steel:lit,12,i=>[(i%4-1.5)*w/4,(Math.floor(i/4)-1)*h/3,.74,w*.135,h*.13,.04]);
      return b;
    }
    const campus=group(acts[3]);
    campus.rotation.set(.2,-.34,0);
    const blocks=[building(campus,0,0,2.8,3),building(campus,-2.32,-.5,1.62,2),building(campus,2.32,-.5,1.62,2)];
    box(campus,steel,0,-1.6,0,6.8,.18,2.6);
    const windowProfile=group(campus);portrait(windowProfile);
    const industry=acts[4];
    building(industry,-2.45,-.48,1.82,2.8).rotation.y=.36;
    const plant=building(industry,2.32,-1,2.2,1.7,true);plant.rotation.y=-.36;
    batch(plant,cube,steel,3,i=>[i*.6-.6,1.32,0,.28,1.4,.34]);
    const bridge=group(industry);
    box(bridge,white,0,-.84,0,3.65,.12,.58);
    batch(bridge,cube,lit,13,i=>[(i-6)*.27,-.62+.012*(i-6)**2,0,.02,.4+.024*(i-6)**2,.02]);
    const net=acts[5];
    batch(net,ball,steel,40,i=>[3.4*Math.cos(i*2.4),2.4*Math.sin(i*2.4),-i*.12,.085]);
    const nodes=Array.from({length:4},(_,i)=>{
      const p=vec(i%2?2:-2,i<2?1.21:-1.21,0);
      link(net,vec(0,0,0),p);
      return dot(net,lit,p.x,p.y,0,.26);
    });
    dot(net,white,0,0,0,.48);
    const thesis=acts[6];
    box(thesis,white,-.7,0,0,2.95,4,.12);
    batch(thesis,cube,ink,12,i=>[-.86,1.6-i*.29,.078,i%4?2:1.38,.08,.026]);
    const scan=box(thesis,lit,-.7,1.85,.17,3.3,.055,.055);
    const threads=[0,1,2].map(i=>{
      const g=group(thesis),y=1.28-i*1.16;
      box(g,steel,2.46,y,.06,.72,.89,.09);
      link(g,vec(.44,y-.25,.15),vec(2.12,y,.15));
      dot(g,lit,.44,y-.25,.15,.1);return g;
    });
    const gather=batch(acts[7],cube,white,96,(i,t)=>{
      const r=3.8*(1-ease(t*2.15))+.08,a=i*2.4;
      return [r*Math.cos(a),r*.72*Math.sin(a),r*Math.cos(i),.19,.27,.025,a,a];
    });
    // A single closed curve, with a tapered tail wrapping through frame zero.
    const curve=new T.CatmullRomCurve3([
      [-3,-.57,.4],[2.9,-.57,.45],[1.5,1.4,1],[-2.5,1.35,0],
      [0,-1,1.4],[2.7,1.1,.6],[.4,.2,1],[-2.7,-.5,1],
      [-1.9,-.45,1],[1.9,-.45,1],[2,1.21,.6],[-2,-1.21,1],
      [-2,1.55,.7],[.55,-1.4,.9],[0,0,.6],[0,.01,.61]
    ].map(p=>vec(...p)),true);
    const coords=new Float32Array(80*3),colors=new Float32Array(coords.length);
    for(let j=0;j<80;j++) colors.set([.3,.92,1].map(v=>v*(j/79)**2),j*3);
    const geo=own(new T.BufferGeometry());
    geo.setAttribute("position",new T.BufferAttribute(coords,3));
    geo.setAttribute("color",new T.BufferAttribute(colors,3));
    const glow={blending:T.AdditiveBlending,transparent:true,depthWrite:false,fog:false};
    const tail=new T.Line(geo,own(new T.LineBasicMaterial({...glow,vertexColors:true})));
    tail.frustumCulled=false;scene.add(tail);
    const pixels=new Uint8Array(64*64*4);
    for(let i=0;i<4096;i++){
      const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
      pixels.set([90,228,255,255*Math.max(0,1-r)**3],i*4);
    }
    const texture=own(new T.DataTexture(pixels,64,64));texture.needsUpdate=true;
    texture.magFilter=T.LinearFilter;
    const flare=new T.Sprite(own(new T.SpriteMaterial({...glow,map:texture})));
    scene.add(flare);
    const spark=dot(scene,lit,0,0,0,.082);
    const overlays=screen.querySelector(".iz-overlays");
    const labels=overlays.querySelectorAll(".iz-caption"),sets=overlays.querySelectorAll(".iz-names");
    const field=overlays.querySelector(".iz-query"), phrase=field.querySelector("span");
    const progress=screen.parentElement.querySelectorAll(".iz-controls i");
    let ratio=1.75, mobile=false,px=0,py=0;
    function resize(){
      const w=Math.max(1,screen.clientWidth),h=Math.max(1,canvas.clientHeight);
      mobile=w<520;
      renderer.setPixelRatio(Math.min(devicePixelRatio,ratio,mobile?1.35:1.75));
      renderer.setSize(w,h,false);
      camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    resize();
    return {canvas,resize,lower(){ratio=Math.max(.8,ratio*.75);resize();},
      draw(time,x,y){
        const f=time/4, index=Math.floor(f),t=f-index;
        px+=(x-px)*.08;py+=(y-py)*.08;
        const phase=f*tau/8;
        const distance=Math.max(9,11.9/camera.aspect)+.75*Math.sin(phase*3);
        camera.position.set(1.36*Math.sin(phase*2)+px*.36,.78*Math.cos(phase*3)+py*.36,distance);
        camera.lookAt(0,0,0);
        acts.forEach((g,i)=>{
          const q=(f-i+12)%8-4,show=ease((q+.12)/.24)*ease((1.12-q)/.24);
          g.visible=show>.001;
          if(g.visible){
            g.scale.setScalar(show);g.position.x=(1-show)*(q<.5?2:-2);
            g.rotation.y=i===0?0:(q-.5)*.28;
          }
          labels[i].style.opacity=ease((q+.05)*7)*ease((1-q)*7);
          progress[i].style.transform=`scaleX(${Math.min(1,Math.max(0,f-i))})`;
        });
        field.style.opacity=index===0?ease((1-t)*6):0;
        const word=query.slice(0,Math.floor(Math.min(1,t*3)*query.length));
        if(index===0 && phrase.textContent!==word) phrase.textContent=word;
        sets.forEach((set,i)=>{
          set.style.opacity=index===i+2?ease((1-t)*6):0;
          if(index===i+2) Array.from(set.children).forEach((el,j)=>el.style.opacity=ease((t-j*.085)*5));
        });
        const local=i=>Math.min(1,Math.max(0,f-i));
        if(acts[1].visible){pages(local(1));matches(local(1));}
        if(acts[2].visible) orbit(local(2));
        if(acts[3].visible){
          const t=local(3);
          const k=ease(t*3);
          windowProfile.scale.setScalar(1-k*.89);windowProfile.position.set(.35*k,0,1.3-.5*k);
          blocks.forEach((b,i)=>b.scale.y=.01+.99*ease((t-i*.11)*3));
        }
        if(acts[4].visible) bridge.scale.x=ease(local(4)*2.8);
        if(acts[5].visible) nodes.forEach((m,i)=>m.scale.setScalar(.08+.25*ease((local(5)-i*.09)*4)));
        if(acts[6].visible){
          const t=local(6);
          scan.position.y=1.78-3.56*ease(t*1.4);
          threads.forEach((g,i)=>g.scale.setScalar(ease((t-.1-i*.2)*6)));
        }
        if(acts[7].visible)gather(f<1?1:local(7));
        for(let i=0;i<80;i++){
          curve.getPoint((1+f/8-(79-i)*.00088)%1,spark.position);
          spark.position.toArray(coords,i*3);
        }
        geo.attributes.position.needsUpdate=true;
        light.position.copy(spark.position);light.position.z+=.48;
        flare.position.copy(spark.position);
        const burst=index===7?ease(t*3)*ease((1-t)*4):0;
        flare.scale.setScalar(1.48+burst*5);spark.scale.setScalar(.082+burst*.43);
        renderer.render(scene,camera);
      }};
  }

  function mount(root,host){
    const film=root.querySelector(".iz-film"),screen=film.querySelector(".iz-screen");
    const controls=film.querySelector(".iz-controls"),button=controls.querySelector("button");
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const events=new AbortController(),opts={signal:events.signal};
    const resources=new Set();
    let scene,frame=0,visible=false,paused=false,last=0,elapsed=0,x=0,y=0,slow=0,dead=false;
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();},{root:host});
    const sizes=new ResizeObserver(()=>{if(scene && !paused)scene.resize();});
    function dispose(){
      dead=true;
      cancelAnimationFrame(frame);observer.disconnect();sizes.disconnect();events.abort();
      film.classList.remove("iz-ready");controls.hidden=true;
      screen.querySelector("canvas")?.remove();
      for(const resource of [...resources].reverse()) {resource.forceContextLoss?.();resource.dispose();}
      resources.clear();scene=null;
    }
    function tick(now){
      if(!root.isConnected){dispose();return;}
      const limit=screen.clientWidth<520?32:0;
      const dt=last?now-last:0;
      if(!last || dt>=limit){
        elapsed=(elapsed+Math.min(100,dt)/1000)%32;last=now;
        slow=dt>(limit?49:23)?slow+1:Math.max(0,slow-1);
        try{
          if(slow>22){scene.lower();slow=0;}
          scene.draw(elapsed,x,y);
          if(controls.hidden){controls.hidden=false;film.classList.add("iz-ready");}
        }catch{dispose();return;}
      }
      frame=requestAnimationFrame(tick);
    }
    function sync(){
      cancelAnimationFrame(frame);last=0;
      if(scene && visible && !paused && !document.hidden && !dead)frame=requestAnimationFrame(tick);
    }
    button.addEventListener("click",()=>{
      paused=!paused;button.textContent=paused?"Oynat":"Duraklat";
      if(!paused)scene.resize();
      sync();
    },opts);
    film.addEventListener("pointermove",e=>{
      if(e.pointerType!=="mouse")return;
      const rect=film.getBoundingClientRect();
      x=(e.clientX-rect.left)/rect.width*2-1;y=1-(e.clientY-rect.top)/rect.height*2;
    },opts);
    film.addEventListener("pointerleave",()=>{x=y=0;},opts);
    document.addEventListener("visibilitychange",sync,opts);
    reduced.addEventListener("change",()=>{if(reduced.matches)dispose();},opts);
    if(!calmMotion()){
      observer.observe(film);sizes.observe(screen);
      import("/static/vendor/three.module.min.js").then(T=>{
        if(dead || !root.isConnected)return;
        scene=build(T,screen,resources);
        scene.canvas.addEventListener("webglcontextlost",dispose,opts);
        sync();
      }).catch(dispose);
    }
    return dispose;
  }
  return {html,mount};
})();
