/* L11 figures: too many instruments pull 2SLS towards OLS, and the Anderson Rubin test against the 2SLS t test
   under a weak instrument. Drawn with the helpers of /assets/notes.js (window.NF); colours come from CSS classes in
   /assets/figs/l11.css. Both use the scalar design of L10 without intercepts: y = xβ + u, x = zθ + r, with z, r, u
   standard normal, Corr(u, r) = ρ and z independent of (u, r). Each draw sets u = ρr + √(1 − ρ²)e with e a fresh N(0, 1). */
(function(){
  'use strict';
  var NF=window.NF;
  if(!NF) return;
  var S=NF.S, R=NF.R, C=NF.C, clamp=NF.clamp, text=NF.text, line=NF.line, setLine=NF.setLine, at=NF.at, poly=NF.poly,
      fmt=NF.fmt, tl=NF.tl, lin=NF.lin, measure=NF.measure, frame=NF.frame, watch=NF.watch,
      range=NF.range, mulberry32=NF.mulberry32, key=NF.key, clip=NF.clip;

  /* ---------- shared ---------- */
  var TWO_PI=6.283185307179586;
  function rd(v,d){ var p=Math.pow(10,d); return Math.round(v*p)/p; }
  /* standard normal draws from one mulberry32 stream, Box Muller, both of each pair used (the cosine first) */
  function normals(seed){
    var r=mulberry32(seed), spare=0, has=false;
    return function(){
      var u, v, m;
      if(has){ has=false; return spare; }
      u=1-r(); v=r(); m=Math.sqrt(-2*Math.log(u));
      spare=m*Math.sin(TWO_PI*v); has=true;
      return m*Math.cos(TWO_PI*v);
    };
  }
  /* the k-th smallest of a[lo..hi], in place (Hoare's selection as written by Wirth) */
  function select(a,lo,hi,k){
    var x, i, j, t;
    while(lo<hi){
      x=a[k]; i=lo; j=hi;
      do{
        while(a[i]<x) i++;
        while(x<a[j]) j--;
        if(i<=j){ t=a[i]; a[i]=a[j]; a[j]=t; i++; j--; }
      } while(i<=j);
      if(j<k) lo=i;
      if(k<i) hi=j;
    }
    return a[k];
  }
  /* quantile p of an unsorted array (reordered in place), linear interpolation between order statistics as for a sorted one */
  function quant(a,p){
    var n=a.length, h=(n-1)*p, i=Math.floor(h), v=select(a,0,n-1,i), m=Infinity, k;
    if(h===i || i+1>=n) return v;
    for(k=i+1;k<n;k++) if(a[k]<m) m=a[k];
    return v+(h-i)*(m-v);
  }
  function pct(v){ return v.toFixed(1)+'%'; }

  /* ---------- 1. Too many instruments: 2SLS moves to OLS as L approaches N ---------- */
  NF.register('l11-many',function(fig){
    var svg=fig.querySelector('svg'), out=fig.querySelector('.nfig-read');
    if(!svg) return;
    /* Design: N = 50, β = 1, x = z₁θ₁ + r, and the instruments are z₁, …, z_L, all N(0, 1) and independent of (r, u):
       z₁ is relevant, z₂, …, z_L are pure noise (θ₂ = … = θ_L = 0), so every instrument is valid.
       2SLS on the first L: β̂ = x′P_L y ÷ x′P_L x, so β̂ − β = x′P_L u ÷ x′P_L x. OLS is the same with P_N = I.
       The simulation works in an orthonormal basis q₁ = z₁ ÷ ‖z₁‖, q₂, …, q_N whose first L vectors span z₁, …, z_L
       (Gram Schmidt). As r and e are N(0, I_N) and independent of Z, the coordinates c_j = q_j′r and d_j = q_j′e are
       independent N(0, 1), also independent of ‖z₁‖. With a₁ = θ₁‖z₁‖ + c₁, a_j = c_j (j ≥ 2) and b_j = ρc_j + √(1 − ρ²)d_j:
       x′P_L x = Σ_{j≤L} a_j², x′P_L u = Σ_{j≤L} a_j b_j. So each sample draws ‖z₁‖² as a sum of N squared normals and the
       c_j, d_j directly: the same joint law of every statistic below as drawing the N × N matrix Z, at a fraction of the cost.
       First stage of x on z₁, …, z_L: uncentred R² = x′P_L x ÷ x′x and F = (x′P_L x ÷ L) ÷ (x′M_L x ÷ (N − L)), H₀: θ = 0.
       At L = N, P_N = I: x̂ = x, R² = 1, F has no degrees of freedom left, and 2SLS is OLS in every sample. */
    var N=50, REPS=4000, BETA=1, SEED=20261125, YLO=0, YHI=2.25, P1=196, P2=64;
    var L=10, th=0.5, rho=0.6, news=0, moves=0, api=null, ST={}, SIM=null, CACHE={}, EST=null, FST=null;
    var W=520, H=420, mL=36, mR=12, xs, y1, y2, G={}, el={};
    var rl=range(fig,'l',0,function(v){ L=clamp(Math.round(v),1,N); moves++; update(); });
    if(rl) L=clamp(Math.round(rl.v()),1,N);
    var rt=range(fig,'theta',2,function(v){ th=rd(v,2); moves++; update(); });
    if(rt) th=rd(rt.v(),2);
    var rr=range(fig,'rho',2,function(v){ rho=rd(v,2); moves++; update(); });
    if(rr) rho=rd(rr.v(),2);
    var nb=fig.querySelector('.nfig-new');
    if(nb) nb.addEventListener('click',function(){ news++; SIM=null; CACHE={}; update(); });

    function sim(){
      if(SIM) return SIM;
      var g=normals(SEED+104729*news), Z=new Float64Array(REPS), Cc=new Float64Array(REPS*N), Dd=new Float64Array(REPS*N), i, j, s, v;
      for(i=0;i<REPS;i++){
        s=0; for(j=0;j<N;j++){ v=g(); s+=v*v; }
        Z[i]=Math.sqrt(s);
        for(j=0;j<N;j++) Cc[i*N+j]=g();
        for(j=0;j<N;j++) Dd[i*N+j]=g();
      }
      SIM={z:Z, c:Cc, d:Dd};
      return SIM;
    }
    /* every L at once for endogeneity p and first stage q: quartiles of 2SLS, mean R², median F */
    function stats(p,q){
      var id=Math.round(p*100)+'|'+Math.round(q*100);
      if(CACHE[id]) return CACHE[id];
      var sm=sim(), s=Math.sqrt(1-p*p), i, j, o, a, b, sxx, sxu, col,
          med=new Float64Array(N), q1=new Float64Array(N), q3=new Float64Array(N), r2=new Float64Array(N), fm=new Float64Array(N);
      if(!EST){ EST=new Float64Array(N*REPS); FST=new Float64Array(N*REPS); }
      for(i=0;i<REPS;i++){
        o=i*N; sxx=0; sxu=0;
        for(j=0;j<N;j++){
          a=sm.c[o+j]; b=p*a+s*sm.d[o+j];
          if(j===0) a+=q*sm.z[i];
          sxx+=a*a; sxu+=a*b;
          EST[j*REPS+i]=BETA+sxu/sxx;
          FST[j*REPS+i]=sxx;
        }
        for(j=0;j<N;j++){
          a=FST[j*REPS+i]; r2[j]+=a/sxx;
          FST[j*REPS+i]=j<N-1?(a/(j+1))/((sxx-a)/(N-1-j)):0;
        }
      }
      for(j=0;j<N;j++){
        col=EST.subarray(j*REPS,(j+1)*REPS);
        med[j]=quant(col,0.5); q1[j]=quant(col,0.25); q3[j]=quant(col,0.75);
        r2[j]/=REPS;
        fm[j]=j<N-1?quant(FST.subarray(j*REPS,(j+1)*REPS),0.5):NaN;
      }
      CACHE[id]={med:med, q1:q1, q3:q3, r2:r2, fm:fm};
      return CACHE[id];
    }

    function draw(){
      var g, i, v, rows, t=[1,10,20,30,40,50], t1=[0,0.5,1,1.5,2], t2=[0,0.5,1];
      W=measure(svg); frame(svg,W,H);
      rows=key(S('g',null,svg),[['rect','l11-band l11-bsw','2SLS middle 50%'],['line','l11-med','2SLS median'],['line','l11-true','β = 1'],
        ['line','l11-plim','OLS limit'],['line','l11-approx','β + ρL ÷ (Nθ₁² + L)']],mL,11,W-4);
      G.t1=16*rows+24; G.b1=G.t1+P1; G.t2=G.b1+30; G.b2=G.t2+P2; H=G.b2+42;
      svg.setAttribute('viewBox','0 0 '+W+' '+H);
      xs=lin(1,N,mL,W-mR); y1=lin(YLO,YHI,G.b1,G.t1); y2=lin(0,1,G.b2,G.t2);
      g=S('g',null,svg);
      for(i=0;i<t.length;i++){
        v=C(xs(t[i]));
        line(g,v,G.t1,v,G.b1,'nf-grid'); line(g,v,G.t2,v,G.b2,'nf-grid'); line(g,v,G.b2,v,G.b2+4,'nf-ax');
        text(g,xs(t[i]),G.b2+17,String(t[i]),null,'middle');
      }
      for(i=0;i<t1.length;i++){ v=C(y1(t1[i])); line(g,mL,v,W-mR,v,t1[i]===0?'nf-ax':'nf-grid'); text(g,mL-7,y1(t1[i])+4,tl(t1[i]),null,'end'); }
      for(i=0;i<t2.length;i++){ v=C(y2(t2[i])); line(g,mL,v,W-mR,v,t2[i]===0?'nf-ax':'nf-grid'); text(g,mL-7,y2(t2[i])+4,tl(t2[i]),null,'end'); }
      text(g,mL,G.t1-8,'2SLS estimate of β','nf-title','start');
      text(g,mL,G.t2-8,'mean first stage R² of x on the L instruments','nf-title','start');
      text(g,(mL+W-mR)/2,G.b2+35,'number of instruments L','nf-title','middle');
      el.c1=clip(svg,mL,G.t1,W-mR-mL,P1);
      el.band=S('path',{'class':'l11-band'},el.c1);
      line(el.c1,mL,C(y1(BETA)),W-mR,C(y1(BETA)),'l11-true');
      el.plim=line(el.c1,0,0,0,0,'l11-plim');
      el.approx=S('path',{'class':'l11-approx'},el.c1);
      el.med=S('path',{'class':'l11-med'},el.c1);
      el.c2=clip(svg,mL-4,G.t2-4,W-mR-mL+8,P2+8);
      el.r2=S('path',{'class':'l11-r2'},el.c2);
      el.g1=line(svg,0,0,0,0,'nf-guide'); el.g2=line(svg,0,0,0,0,'nf-guide');
      el.d1=S('circle',{r:4.5,'class':'l11-dot'},svg);
      el.d2=S('circle',{r:4,'class':'l11-dot2'},svg);
      update();
    }
    function yc(v){ return clamp(y1(v),G.t1-40,G.b1+40); }
    function update(){
      var res=stats(rho,th), j=L-1, i, x, md=[], up=[], lo=[], ap=[], rq=[], plim=BETA+rho/(th*th+1), conc=N*th*th, appr, s;
      if(!el.med) return;
      for(i=0;i<N;i++){
        x=xs(i+1); md.push([x,yc(res.med[i])]); up.push([x,yc(res.q3[i])]); lo.push([x,yc(res.q1[i])]);
        rq.push([x,y2(res.r2[i])]);
      }
      for(i=0;i<=196;i++){ x=1+(N-1)*i/196; ap.push([xs(x),yc(BETA+rho*x/(conc+x))]); }
      el.med.setAttribute('d',poly(md));
      el.band.setAttribute('d',poly(up.concat(lo.reverse()))+'Z');
      el.approx.setAttribute('d',poly(ap));
      el.r2.setAttribute('d',poly(rq));
      setLine(el.plim,mL,C(y1(plim)),W-mR,C(y1(plim)));
      x=C(xs(L));
      setLine(el.g1,x,G.t1,x,G.b1); setLine(el.g2,x,G.t2,x,G.b2);
      at(el.d1,xs(L),clamp(y1(res.med[j]),G.t1,G.b1)); at(el.d2,xs(L),y2(res.r2[j]));
      appr=BETA+rho*L/(conc+L);
      ST={med2sls:rd(res.med[j],3), iqr2sls:rd(res.q3[j]-res.q1[j],3), olslim:rd(plim,3), olsmed:rd(res.med[N-1],3),
          r2fs:rd(res.r2[j],3), ffs:L<N?rd(res.fm[j],2):'none', approx:rd(appr,3), conc:rd(conc,1)};
      if(out){
        out.textContent='L = '+L+'   N = '+N+'   θ₁ = '+th.toFixed(2)+'   ρ = '+rho.toFixed(2)+'   Nθ₁² = '+conc.toFixed(1)+
          '\nfirst stage   mean R² '+ST.r2fs.toFixed(3)+'   ';
        if(L<N) out.appendChild(document.createTextNode('median F '+ST.ffs.toFixed(2)));
        else { s=document.createElement('span'); s.className='nf-warn'; s.textContent='x̂ = x, so 2SLS is OLS in every sample'; out.appendChild(s); }
        out.appendChild(document.createTextNode('\n2SLS   median '+fmt(ST.med2sls,3)+'   IQR '+ST.iqr2sls.toFixed(3)+
          '\nguide  β + ρL ÷ (Nθ₁² + L) = '+fmt(ST.approx,3)+
          '\nOLS    limit β + ρ ÷ (θ₁² + 1) = '+fmt(ST.olslim,3)+'   median '+fmt(ST.olsmed,3)));
      }
      if(api) api.changed();
    }
    /* get: l (number of instruments L), n (sample size N = 50), theta (θ₁, the coefficient on z₁), rho (ρ = Corr(u, r)),
       conc (Nθ₁²), med2sls and iqr2sls (Monte Carlo median and interquartile range of the 2SLS estimate with L instruments),
       olslim (plim of OLS, β + ρ ÷ (θ₁² + 1)), olsmed (Monte Carlo median of OLS, which is 2SLS at L = N),
       approx (ratio of expectations β + E[x′P_L u] ÷ E[x′P_L x] = β + ρL ÷ (Nθ₁² + L)), r2fs (mean first stage R² of x on
       z₁, …, z_L), ffs (median first stage F on (L, N − L) degrees of freedom; the string none at L = N), news (New draws
       presses), moves (slider changes). Numbers are rounded as the readout shows them. set: l, theta, rho, news. */
    api=NF.api({
      get:function(){ return {l:L, n:N, theta:th, rho:rho, conc:ST.conc, med2sls:ST.med2sls, iqr2sls:ST.iqr2sls, olslim:ST.olslim, olsmed:ST.olsmed,
        approx:ST.approx, r2fs:ST.r2fs, ffs:ST.ffs, news:news, moves:moves}; },
      set:function(st){
        if('l' in st && rl && isFinite(+st.l) && clamp(Math.round(+st.l),1,N)!==L) rl.set(Math.round(+st.l));
        if('theta' in st && rt && isFinite(+st.theta) && rd(clamp(+st.theta,0,1),2)!==th) rt.set(+st.theta);
        if('rho' in st && rr && isFinite(+st.rho) && rd(clamp(+st.rho,0,0.95),2)!==rho) rr.set(+st.rho);
        if('news' in st && nb) while(news<+st.news) nb.click();
      }
    });
    draw();
    watch(svg,draw);
    return api;
  });

  /* ---------- 2. Weak instrument robust inference: the Anderson Rubin test against the 2SLS t test ---------- */
  NF.register('l11-ar',function(fig){
    var svg=fig.querySelector('svg'), out=fig.querySelector('.nfig-read');
    if(!svg) return;
    /* Design: N = 100, y = x₂β₂ + u, x₂ = z₁θ₁ + r, no exogenous x₁ and no intercept; z₁, r, e are N(0, 1) and
       u = ρr + √(1 − ρ²)e. H₀: β₂ = β₂⁰ at the 5% level; every number below depends on β₂ only through Δ = β₂ − β₂⁰.
       2SLS t test: β̂₂ = z′y ÷ z′x, se = √(σ̂²z′z) ÷ |z′x| with σ̂² = N⁻¹Σ(yᵢ − xᵢβ̂₂)², reject when |t| > 1.96.
       Anderson Rubin: OLS of y − β₂⁰x on z₁, γ̂ = z′(y − β₂⁰x) ÷ z′z, s² its residual variance on N − 1 degrees of freedom,
       reject when |γ̂ ÷ √(s² ÷ z′z)| > t₉₉(0.975) = 1.98422. Under H₀, y − β₂⁰x = u: the statistic is exactly t₉₉ whatever θ₁.
       Each of 10000 samples keeps six sums z′z, z′r, z′e, r′r, r′e, e′e; x and u are linear in (z, r, e), so these give
       every statistic at any θ₁, ρ and Δ from one set of draws. Expected first stage F (OLS of x on z, s_r² on N − 1
       degrees of freedom): E[F] = (1 + Nθ₁²)(N − 1) ÷ (N − 3), as Fθ̂ is a noncentral χ²₁ with E[λ] = Nθ₁² over χ²_{N−1} ÷ (N − 1). */
    var N=100, REPS=10000, SEED=20261202, Z2=3.8414588206941254, TC=1.9842169515864174, TC2=TC*TC,
        NT=121, DLO=-3, DHI=3, DST=0.05, ND=121, DALT=1, FLO=1, FHI=150, YMAX=0.45, P1=170, P2=136;
    var th=0.1, rho=0.9, news=0, moves=0, api=null, ST={}, SUM=null, SZ={}, PW={};
    var W=520, H=440, mL=40, mR=12, xs1, ys1, xs2, ys2, G={}, el={};
    var rt=range(fig,'theta',2,function(v){ th=rd(v,2); moves++; update(); });
    if(rt) th=rd(rt.v(),2);
    var rr=range(fig,'rho',2,function(v){ rho=rd(v,2); moves++; update(); });
    if(rr) rho=rd(rr.v(),2);
    var nb=fig.querySelector('.nfig-new');
    if(nb) nb.addEventListener('click',function(){ news++; SUM=null; SZ={}; PW={}; update(); });

    function sim(){
      if(SUM) return SUM;
      var g=normals(SEED+104729*news), A=[], k, i, n, z, r, e, zz, zr, ze, rr2, re, ee;
      for(k=0;k<6;k++) A.push(new Float64Array(REPS));
      for(i=0;i<REPS;i++){
        zz=0; zr=0; ze=0; rr2=0; re=0; ee=0;
        for(n=0;n<N;n++){
          z=g(); r=g(); e=g();
          zz+=z*z; zr+=z*r; ze+=z*e; rr2+=r*r; re+=r*e; ee+=e*e;
        }
        A[0][i]=zz; A[1][i]=zr; A[2][i]=ze; A[3][i]=rr2; A[4][i]=re; A[5][i]=ee;
      }
      SUM=A;
      return SUM;
    }
    function fexp(q){ return (1+N*q*q)*(N-1)/(N-3); }
    /* H₀ true (Δ = 0): percent of samples in which each test rejects, the t test at θ₁ = 0, 0.01, …, 1.2 */
    function sizes(p){
      var id=Math.round(p*100);
      if(SZ[id]) return SZ[id];
      var A=sim(), s=Math.sqrt(1-p*p), ct=new Float64Array(NT), car=0, i, k, q, zz, zr, zu, ru, uu, zx, xx, xu, c, s2;
      for(i=0;i<REPS;i++){
        zz=A[0][i]; zr=A[1][i];
        zu=p*zr+s*A[2][i]; ru=p*A[3][i]+s*A[4][i]; uu=p*p*A[3][i]+2*p*s*A[4][i]+s*s*A[5][i];
        if(zu*zu*(N-1)>TC2*(zz*uu-zu*zu)) car++;
        for(k=0;k<NT;k++){
          q=k/100; zx=q*zz+zr; xx=q*q*zz+2*q*zr+A[3][i]; xu=q*zu+ru;
          c=zu/zx; s2=Math.max(uu-2*c*xu+c*c*xx,0)/N;
          if(c*c*zx*zx>Z2*s2*zz) ct[k]++;
        }
      }
      for(k=0;k<NT;k++) ct[k]*=100/REPS;
      SZ[id]={t:ct, ar:100*car/REPS};
      return SZ[id];
    }
    /* at θ₁ = q: percent rejecting H₀ when the truth is β₂⁰ + Δ, Δ = −3, −2.95, …, 3 */
    function power(p,q){
      var id=Math.round(p*100)+'|'+Math.round(q*100);
      if(PW[id]) return PW[id];
      var A=sim(), s=Math.sqrt(1-p*p), ct=new Float64Array(ND), ca=new Float64Array(ND), i, m, d, zz, zr, zu, uu, zx, xx, xu, c, s2, lim, zw, ww;
      for(i=0;i<REPS;i++){
        zz=A[0][i]; zr=A[1][i];
        zu=p*zr+s*A[2][i]; uu=p*p*A[3][i]+2*p*s*A[4][i]+s*s*A[5][i];
        zx=q*zz+zr; xx=q*q*zz+2*q*zr+A[3][i]; xu=q*zu+p*A[3][i]+s*A[4][i];
        c=zu/zx; s2=Math.max(uu-2*c*xu+c*c*xx,0)/N; lim=Z2*s2*zz/(zx*zx);
        for(m=0;m<ND;m++){
          d=DLO+m*DST;
          /* 2SLS: β̂₂ − β₂⁰ = Δ + z′u ÷ z′x, and its residuals, hence σ̂², do not depend on Δ */
          if((d+c)*(d+c)>lim) ct[m]++;
          /* Anderson Rubin: w = y − β₂⁰x = Δx + u */
          zw=d*zx+zu; ww=d*d*xx+2*d*xu+uu;
          if(zw*zw*(N-1)>TC2*(zz*ww-zw*zw)) ca[m]++;
        }
      }
      for(m=0;m<ND;m++){ ct[m]*=100/REPS; ca[m]*=100/REPS; }
      PW[id]={t:ct, ar:ca};
      return PW[id];
    }
    function fx(F){ return mL+Math.log(F/FLO)/Math.log(FHI/FLO)*(W-mR-mL); }

    function draw(){
      var g, i, v, rows, tf=[1,2,5,10,20,50,100], ty1=[0,0.1,0.2,0.3,0.4], td=[-3,-2,-1,0,1,2,3], ty2=[0,0.25,0.5,0.75,1];
      W=measure(svg); frame(svg,W,H);
      rows=key(S('g',null,svg),[['line','l11-t','2SLS t test'],['line','l11-ar','Anderson Rubin test'],['line','l11-nom','nominal 5%']],mL,11,W-4);
      G.t1=16*rows+26; G.b1=G.t1+P1; G.t2=G.b1+62; G.b2=G.t2+P2; H=G.b2+42;
      svg.setAttribute('viewBox','0 0 '+W+' '+H);
      ys1=lin(0,YMAX,G.b1,G.t1); xs2=lin(DLO,DHI,mL,W-mR); ys2=lin(0,1,G.b2,G.t2);
      g=S('g',null,svg);
      for(i=0;i<tf.length;i++){
        v=C(fx(tf[i]));
        line(g,v,G.t1,v,G.b1,tf[i]===10?'l11-f10':'nf-grid'); line(g,v,G.b1,v,G.b1+4,'nf-ax');
        text(g,fx(tf[i]),G.b1+17,String(tf[i]),null,'middle');
      }
      for(i=0;i<ty1.length;i++){ v=C(ys1(ty1[i])); line(g,mL,v,W-mR,v,ty1[i]===0?'nf-ax':'nf-grid'); text(g,mL-7,ys1(ty1[i])+4,Math.round(ty1[i]*100)+'%',null,'end'); }
      for(i=0;i<td.length;i++){
        v=C(xs2(td[i]));
        line(g,v,G.t2,v,G.b2,td[i]===0?'nf-ax':'nf-grid'); line(g,v,G.b2,v,G.b2+4,'nf-ax');
        text(g,xs2(td[i]),G.b2+17,tl(td[i]),null,'middle');
      }
      for(i=0;i<ty2.length;i++){ v=C(ys2(ty2[i])); line(g,mL,v,W-mR,v,ty2[i]===0?'nf-ax':'nf-grid'); text(g,mL-7,ys2(ty2[i])+4,Math.round(ty2[i]*100)+'%',null,'end'); }
      text(g,mL,G.t1-8,'H₀ true: rejection rate (size)','nf-title','start');
      el.f10=text(g,fx(10)+5,G.t1+12,'F = 10','nf-lab nf-halo','start');
      text(g,(mL+W-mR)/2,G.b1+34,'expected first stage F, log scale','nf-title','middle');
      el.t2=text(g,mL,G.t2-8,'','nf-title','start');
      text(g,(mL+W-mR)/2,G.b2+35,'true β₂ − β₂⁰','nf-title','middle');
      el.c1=clip(svg,mL,G.t1-4,W-mR-mL,P1+8);
      line(el.c1,mL,C(ys1(0.05)),W-mR,C(ys1(0.05)),'l11-nom');
      el.sar=S('path',{'class':'l11-ar'},el.c1);
      el.st=S('path',{'class':'l11-t'},el.c1);
      el.c2=clip(svg,mL,G.t2-4,W-mR-mL,P2+8);
      line(el.c2,mL,C(ys2(0.05)),W-mR,C(ys2(0.05)),'l11-nom');
      el.par=S('path',{'class':'l11-ar'},el.c2);
      el.pt=S('path',{'class':'l11-t'},el.c2);
      el.g1=line(svg,0,0,0,0,'nf-guide'); el.g2=line(svg,0,0,0,0,'nf-guide');
      el.d1t=S('circle',{r:4,'class':'l11-dott'},svg); el.d1a=S('circle',{r:4,'class':'l11-dota'},svg);
      el.d2t=S('circle',{r:4,'class':'l11-dott'},svg); el.d2a=S('circle',{r:4,'class':'l11-dota'},svg);
      update();
    }
    function update(){
      var sz=sizes(rho), pw=power(rho,th), k=Math.round(th*100), ma=Math.round((DALT-DLO)/DST), i, x, a=[], b=[], c=[], d=[], F=fexp(th), s;
      if(!el.st) return;
      for(i=0;i<NT;i++){ x=fx(fexp(i/100)); a.push([x,ys1(sz.t[i]/100)]); b.push([x,ys1(sz.ar/100)]); }
      el.st.setAttribute('d',poly(a)); el.sar.setAttribute('d',poly(b));
      for(i=0;i<ND;i++){ x=xs2(DLO+i*DST); c.push([x,ys2(pw.t[i]/100)]); d.push([x,ys2(pw.ar[i]/100)]); }
      el.pt.setAttribute('d',poly(c)); el.par.setAttribute('d',poly(d));
      x=C(fx(F)); setLine(el.g1,x,G.t1,x,G.b1);
      /* the F = 10 label sits on the side of its line away from the guide */
      s=F>=10;
      el.f10.setAttribute('x',R(fx(10)+(s?-5:5))); el.f10.setAttribute('text-anchor',s?'end':'start');
      at(el.d1t,fx(F),clamp(ys1(sz.t[k]/100),G.t1,G.b1)); at(el.d1a,fx(F),ys1(sz.ar/100));
      x=C(xs2(DALT)); setLine(el.g2,x,G.t2,x,G.b2);
      at(el.d2t,xs2(DALT),ys2(pw.t[ma]/100)); at(el.d2a,xs2(DALT),ys2(pw.ar[ma]/100));
      el.t2.textContent='H₀ false: rejection rate at θ₁ = '+th.toFixed(2);
      ST={conc:rd(N*th*th,2), fexp:rd(F,2), sizet:rd(sz.t[k],1), sizear:rd(sz.ar,1), powar:rd(pw.ar[ma],1), powt:rd(pw.t[ma],1)};
      if(out){
        s='θ₁ = '+th.toFixed(2)+'   ρ = '+rho.toFixed(2)+'   N = '+N+'   Nθ₁² = '+ST.conc.toFixed(2)+'   E[F] = '+ST.fexp.toFixed(2)+
          '\nH₀ true, rejected:   t test '+pct(ST.sizet)+'   Anderson Rubin '+pct(ST.sizear)+
          '\nβ₂ − β₂⁰ = '+DALT+', rejected:   Anderson Rubin '+pct(ST.powar)+'   t test '+pct(ST.powt);
        out.textContent=s;
      }
      if(api) api.changed();
    }
    /* get: theta (θ₁), rho (ρ = Corr(u, r)), n (N = 100), conc (concentration Nθ₁²), fexp (expected first stage F,
       (1 + Nθ₁²)(N − 1) ÷ (N − 3)), sizet and sizear (percent of the 10000 samples in which the 2SLS t test and the
       Anderson Rubin test reject the true H₀), delta (the stated alternative β₂ − β₂⁰ = 1), powar and powt (percent
       rejecting H₀ when β₂ − β₂⁰ = 1: the power of Anderson Rubin, and the t test's rejection rate), news (New draws
       presses), moves (slider changes). Numbers are rounded as the readout shows them. set: theta, rho, news. */
    api=NF.api({
      get:function(){ return {theta:th, rho:rho, n:N, conc:ST.conc, fexp:ST.fexp, sizet:ST.sizet, sizear:ST.sizear, delta:DALT,
        powar:ST.powar, powt:ST.powt, news:news, moves:moves}; },
      set:function(st){
        if('theta' in st && rt && isFinite(+st.theta) && rd(clamp(+st.theta,0,1.2),2)!==th) rt.set(+st.theta);
        if('rho' in st && rr && isFinite(+st.rho) && rd(clamp(+st.rho,0,0.95),2)!==rho) rr.set(+st.rho);
        if('news' in st && nb) while(news<+st.news) nb.click();
      }
    });
    draw();
    watch(svg,draw);
    return api;
  });

  /* figures already on the page when this file loads (a standalone widget page) start now */
  if(window.initNoteFigures) window.initNoteFigures(document);
})();

/* L11 figure l11-tests: the Hausman test of endogeneity and the Sargan test of overidentifying restrictions, by Monte Carlo.
   Drawn with the helpers of /assets/notes.js (window.NF); colours come from CSS variables in /assets/figs/l11.css (classes l11t-).
   Design: no intercepts, β = 1, conditional homoskedasticity. Each observation draws independent standard normals z₁, z₂, r, e.
   Hausman: one instrument z = z₁, xᵢ = θzᵢ + rᵢ, uᵢ = ρrᵢ + √(1 − ρ²)eᵢ, so E[zu] = 0, E[xu] = ρ, Var(u) = 1, and H₀: E[xu] = 0 is ρ = 0.
   Sargan: two instruments, xᵢ = θz₁ᵢ + θz₂ᵢ + rᵢ, uᵢ = γz₂ᵢ + ρrᵢ + √(1 − γ² − ρ²)eᵢ, so Corr(z₂, u) = γ, E[z₁u] = 0, Var(u) = 1,
   and H₀: E[zᵢuᵢ] = 0_L is γ = 0. With L = 1 the only instrument is z₂, and J is identically 0.
   The leading semicolon keeps this file safe to append after another lecture file. */
;(function(){
  'use strict';
  var NF=window.NF;
  if(!NF) return;
  var S=NF.S, C=NF.C, clamp=NF.clamp, text=NF.text, line=NF.line, setLine=NF.setLine, at=NF.at, poly=NF.poly,
      fmt=NF.fmt, tl=NF.tl, lin=NF.lin, measure=NF.measure, frame=NF.frame, watch=NF.watch, seg=NF.seg,
      range=NF.range, mulberry32=NF.mulberry32, key=NF.key, clip=NF.clip, local=NF.local, capture=NF.capture;

  var REPS=4000, NSUM=10, CRIT=3.841458820694124, TWO_PI=6.283185307179586;
  /* a slider that steps through a list of values; the label shows the value, not the index */
  function steps(fig,k,vals,cb){
    var inp=fig.querySelector('input[data-k="'+k+'"]'), val, hi=vals.length-1;
    if(!inp) return null;
    val=inp.parentNode.querySelector('.nfig-val');
    inp.min='0'; inp.max=String(hi); inp.step='1';
    function show(i){
      inp.value=String(i);
      inp.style.setProperty('--p',(i/hi*100).toFixed(1)+'%');
      if(val) val.textContent=String(vals[i]);
      inp.setAttribute('aria-valuetext','N = '+vals[i]);
    }
    inp.addEventListener('input',function(){ var i=Math.round(+inp.value); show(i); cb(vals[i],i); });
    show(clamp(Math.round(+inp.value),0,hi));
    return {el:inp, i:function(){ return Math.round(+inp.value); }, show:show};
  }
  function nearest(vals,v){ var i, b=0; for(i=1;i<vals.length;i++) if(Math.abs(vals[i]-v)<Math.abs(vals[b]-v)) b=i; return b; }
  function rd(v,d){ var p=Math.pow(10,d); return Math.round(v*p)/p; }
  /* the k-th smallest of a[0..n-1] (0 based), rearranging a in place */
  function select(a,k){
    var lo=0, hi=a.length-1, i, j, p, t, m;
    while(hi>lo){
      m=(lo+hi)>>1;
      if(a[m]<a[lo]){ t=a[m]; a[m]=a[lo]; a[lo]=t; }
      if(a[hi]<a[lo]){ t=a[hi]; a[hi]=a[lo]; a[lo]=t; }
      if(a[hi]<a[m]){ t=a[hi]; a[hi]=a[m]; a[m]=t; }
      p=a[m]; i=lo; j=hi;
      while(i<=j){
        while(a[i]<p) i++;
        while(a[j]>p) j--;
        if(i<=j){ t=a[i]; a[i]=a[j]; a[j]=t; i++; j--; }
      }
      if(k<=j) hi=j; else if(k>=i) lo=i; else return a[k];
    }
    return a[k];
  }
  /* sample median, the mean of the two middle order statistics when the count is even (as numpy.median) */
  function median(a){
    var n=a.length, h=n>>1, v=select(a,h), w, i;
    if(n%2) return v;
    w=-Infinity;
    for(i=0;i<h;i++) if(a[i]>w) w=a[i];
    return (v+w)/2;
  }
  /* background work in short slices, started once the figure is near the screen; next() returns false when nothing is left */
  function warmer(fig,next){
    var t=0, seen=false;
    function tick(){ t=0; if(next()) t=setTimeout(tick,16); }
    function kick(){ if(seen && !t) t=setTimeout(tick,60); }
    if(window.IntersectionObserver){
      new IntersectionObserver(function(en){ for(var i=0;i<en.length;i++) if(en[i].isIntersecting){ seen=true; kick(); } },{rootMargin:'300px'}).observe(fig);
    } else { seen=true; }
    return kick;
  }
  /* a readout line: _{2SLS} is a subscript, and a hatted Greek letter gets its hat from CSS,
     since the site font sets a combining circumflex beside a Greek letter instead of above it */
  function say(out,s){
    var re=/_\{([^}]*)\}|([βδσ])̂/g, last=0, m, e;
    while(out.firstChild) out.removeChild(out.firstChild);
    while((m=re.exec(s))){
      if(m.index>last) out.appendChild(document.createTextNode(s.slice(last,m.index)));
      if(m[1]){ e=document.createElement('sub'); e.textContent=m[1]; }
      else { e=document.createElement('span'); e.className='l11t-hat'; e.textContent=m[2]; }
      out.appendChild(e);
      last=re.lastIndex;
    }
    if(last<s.length) out.appendChild(document.createTextNode(s.slice(last)));
  }
  var SUP={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻'};
  /* a tiny number such as 2 × 10⁻²⁸ */
  function sci(d){
    d=Math.abs(d);
    if(d===0) return '0';
    var e=Math.floor(Math.log(d)/Math.LN10), m=Math.round(d/Math.pow(10,e));
    if(m>=10){ m=1; e++; }
    return m+' × 10'+String(e).split('').map(function(c){ return SUP[c]; }).join('');
  }

  NF.register('l11-tests',function(fig){
    var svg=fig.querySelector('svg'), out=fig.querySelector('.nfig-read');
    if(!svg) return;
    var NS=[50,100,200,500,1000,2000], SEED=20261125, YLO=0.8, YHI=2, PH1=128, PH2=92;
    /* the x axis of each test: the grid of the curve is the slider's grid */
    var AX={haus:{hi:0.9, st:0.05, t:[0,0.2,0.4,0.6,0.8], name:'ρ = Corr(u, r), endogeneity of x'},
            sarg:{hi:0.4, st:0.02, t:[0,0.1,0.2,0.3,0.4], name:'γ = Corr(z₂, u), invalidity of z₂'}};
    var ni=2, n=200, rho=0.3, th=0.5, gam=0.2, news=0, moves=0, api=null, ST={}, SIM=null, CACHE={}, drag=false;
    var W=520, H=360, mL=36, mR=12, xs, y1, y2, G={}, el={};
    var mode=seg(fig,'data-test',function(v){ if((v!=='haus' && v!=='sarg' && v!=='sarg1') || v===mode) return; mode=v; moves++; lock(); draw(); });
    if(mode!=='sarg' && mode!=='sarg1') mode='haus';
    var rr=range(fig,'rho',2,function(v){ rho=rd(v,2); moves++; update(); });
    if(rr) rho=rd(rr.v(),2);
    var rt=range(fig,'theta',2,function(v){ th=rd(v,2); moves++; update(); });
    if(rt) th=rd(rt.v(),2);
    var rg=range(fig,'gamma',2,function(v){ gam=rd(v,2); moves++; update(); });
    if(rg) gam=rd(rg.v(),2);
    var rs=steps(fig,'n',NS,function(v,i){ n=v; ni=i; moves++; update(); });
    if(rs){ ni=rs.i(); n=NS[ni]; }
    var nb=fig.querySelector('.nfig-new');
    if(nb) nb.addEventListener('click',function(){ news++; SIM=null; CACHE={}; update(); });
    function ax(){ return AX[mode==='haus'?'haus':'sarg']; }
    /* γ plays no part in the Hausman design */
    function lock(){
      if(!rg) return;
      var off=mode==='haus';
      rg.el.disabled=off;
      rg.wrap.setAttribute('class',off?'nfig-range is-off':'nfig-range');
    }
    lock();

    /* One simulation serves every ρ, θ, γ and both tests. REPS samples grow from one N on the slider to the next. Each
       observation draws z₁, z₂ then r, e by two Box Muller pairs, and each sample keeps ten uncentred sums:
       Σz₁², Σz₁z₂, Σz₂², Σz₁r, Σz₂r, Σr², Σz₁e, Σz₂e, Σre, Σe². x and u are linear in (z₁, z₂, r, e), so these give every
       cross product of z₁, z₂, x and u at any ρ, θ and γ. The draws run stop by stop, sample by sample, so slicing does not matter. */
    function sim(){
      if(SIM) return SIM;
      var rnd=mulberry32(SEED+104729*news), k=0, r=0, A=new Float64Array(NSUM*REPS), SN=[];
      /* draw about budget observations, stopping early once stop lim − 1 is complete */
      function step(budget,lim){
        var n0, n1, i, o, g, t, z1, z2, v, e, a0, a1, a2, a3, a4, a5, a6, a7, a8, a9;
        lim=Math.min(lim||NS.length,NS.length);
        while(k<lim && budget>0){
          n0=k?NS[k-1]:0; n1=NS[k];
          for(;r<REPS && budget>0;r++){
            o=r*NSUM;
            a0=A[o]; a1=A[o+1]; a2=A[o+2]; a3=A[o+3]; a4=A[o+4]; a5=A[o+5]; a6=A[o+6]; a7=A[o+7]; a8=A[o+8]; a9=A[o+9];
            for(i=n0;i<n1;i++){
              g=Math.sqrt(-2*Math.log(1-rnd())); t=TWO_PI*rnd(); z1=g*Math.cos(t); z2=g*Math.sin(t);
              g=Math.sqrt(-2*Math.log(1-rnd())); t=TWO_PI*rnd(); v=g*Math.cos(t); e=g*Math.sin(t);
              a0+=z1*z1; a1+=z1*z2; a2+=z2*z2; a3+=z1*v; a4+=z2*v; a5+=v*v; a6+=z1*e; a7+=z2*e; a8+=v*e; a9+=e*e;
            }
            A[o]=a0; A[o+1]=a1; A[o+2]=a2; A[o+3]=a3; A[o+4]=a4; A[o+5]=a5; A[o+6]=a6; A[o+7]=a7; A[o+8]=a8; A[o+9]=a9;
            budget-=n1-n0;
          }
          if(r>=REPS){ SN[k]=Float64Array.from(A); k++; r=0; }
        }
        return k<NS.length;
      }
      SIM={step:step, at:function(j){ while(!SN[j]) step(Infinity,j+1); return SN[j]; }, left:function(){ return k<NS.length; }};
      return SIM;
    }
    var B1=new Float64Array(REPS), B2=new Float64Array(REPS), B3=new Float64Array(REPS), B4=new Float64Array(REPS);
    /* Hausman at endogeneity p, first stage q, stop k. With b the estimator minus β:
       OLS b = x′u ÷ x′x, 2SLS b = z′u ÷ z′x, σ̂² = N⁻¹Σûᵢ² from each one's own residuals ûᵢ = yᵢ − xᵢβ̂,
       avar̂(β̂) = σ̂²_OLS (x′x)⁻¹ and avar̂(β̂_2SLS) = σ̂²_2SLS (x′Z(Z′Z)⁻¹Z′x)⁻¹ = σ̂²_2SLS z′z ÷ (z′x)², and
       h = (β̂_2SLS − β̂)² ÷ (avar̂(β̂_2SLS) − avar̂(β̂)). The denominator is positive here: OLS minimises the sum of squared
       residuals, so σ̂²_2SLS ≥ σ̂²_OLS, and x′P_Zx ≤ x′x. A sample where it is not counts in bad and is left out of the rate and mean. */
    function haus(p,q,k){
      var id='h|'+Math.round(p*100)+'|'+Math.round(q*100)+'|'+k;
      if(CACHE[id]) return CACHE[id];
      var a=sim().at(k), N=NS[k], c=Math.sqrt(1-p*p), i, o, zz, zr, rr2, ze, re, ee, zx, zu, xx, ru, xu, uu, bo, bi, s2o, s2i, D, h,
          rej=0, sum=0, bad=0;
      for(i=0;i<REPS;i++){
        o=i*NSUM; zz=a[o]; zr=a[o+3]; rr2=a[o+5]; ze=a[o+6]; re=a[o+8]; ee=a[o+9];
        zx=q*zz+zr; zu=p*zr+c*ze; xx=q*q*zz+2*q*zr+rr2; ru=p*rr2+c*re; xu=q*zu+ru; uu=p*p*rr2+2*p*c*re+c*c*ee;
        bo=xu/xx; bi=zu/zx;
        s2o=Math.max(uu-bo*xu,0)/N; s2i=Math.max(uu-2*bi*xu+bi*bi*xx,0)/N;
        D=s2i*zz/(zx*zx)-s2o/xx;
        B1[i]=bo; B2[i]=bi;
        if(D>0 && isFinite(D)){ h=(bi-bo)*(bi-bo)/D; sum+=h; if(h>CRIT) rej++; } else bad++;
      }
      CACHE[id]={rej:100*rej/(REPS-bad), mean:sum/(REPS-bad), bad:bad, ols:1+median(B1), iv:1+median(B2)};
      return CACHE[id];
    }
    /* Sargan at invalidity gm, endogeneity p, first stage q, stop k, with L instruments (2: z₁ and z₂, 1: z₂ alone).
       β̂_2SLS − β = (x′Z(Z′Z)⁻¹Z′u) ÷ (x′Z(Z′Z)⁻¹Z′x), û = y − xβ̂_2SLS, Z′û = Z′u − Z′x(β̂_2SLS − β), σ̂² = N⁻¹û′û and
       J = û′Z(Z′Z)⁻¹Z′û ÷ σ̂². Also the OLS slope and the slopes with z₁ alone and with z₂ alone, (zⱼ′x)⁻¹zⱼ′y. */
    function sarg(gm,p,q,L,k){
      var id='s|'+Math.round(gm*100)+'|'+Math.round(p*100)+'|'+Math.round(q*100)+'|'+L+'|'+k;
      if(CACHE[id]) return CACHE[id];
      var a=sim().at(k), N=NS[k], c=Math.sqrt(Math.max(1-gm*gm-p*p,0)), i, o, s11, s12, s22, det, g1, g2, w1, w2, ru, eu, rx, xx, xu, uu,
          gag, gaw, b, m1, m2, qf, s2, J, rej=0, sum=0, jmax=0;
      for(i=0;i<REPS;i++){
        o=i*NSUM; s11=a[o]; s12=a[o+1]; s22=a[o+2];
        g1=q*(s11+s12)+a[o+3];               /* z₁′x */
        g2=q*(s12+s22)+a[o+4];               /* z₂′x */
        w1=gm*s12+p*a[o+3]+c*a[o+6];         /* z₁′u */
        w2=gm*s22+p*a[o+4]+c*a[o+7];         /* z₂′u */
        rx=q*(a[o+3]+a[o+4])+a[o+5];         /* r′x */
        ru=gm*a[o+4]+p*a[o+5]+c*a[o+8];      /* r′u */
        eu=gm*a[o+7]+p*a[o+8]+c*a[o+9];      /* e′u */
        xx=q*(g1+g2)+rx; xu=q*(w1+w2)+ru; uu=gm*w2+p*ru+c*eu;
        if(L===2){
          det=s11*s22-s12*s12;
          gag=(s22*g1*g1-2*s12*g1*g2+s11*g2*g2)/det;
          gaw=(s22*g1*w1-s12*(g1*w2+g2*w1)+s11*g2*w2)/det;
          b=gaw/gag; m1=w1-g1*b; m2=w2-g2*b;
          qf=(s22*m1*m1-2*s12*m1*m2+s11*m2*m2)/det;
        } else {
          b=w2/g2; m2=w2-g2*b; qf=m2*m2/s22;
        }
        s2=Math.max(uu-2*b*xu+b*b*xx,0)/N;
        J=qf/s2;
        sum+=J; if(J>CRIT) rej++; if(Math.abs(J)>jmax) jmax=Math.abs(J);
        B1[i]=xu/xx; B2[i]=b; B3[i]=w1/g1; B4[i]=w2/g2;
      }
      CACHE[id]={rej:100*rej/REPS, mean:sum/REPS, jmax:jmax, bad:0, ols:1+median(B1), iv:1+median(B2), iv1:1+median(B3), iv2:1+median(B4)};
      return CACHE[id];
    }
    /* the result at grid value v of the current test's x axis */
    function cell(v){ return mode==='haus'?haus(v,th,ni):sarg(v,rho,th,mode==='sarg'?2:1,ni); }
    function grid(){ var A=ax(), m=Math.round(A.hi/A.st), g=[], i; for(i=0;i<=m;i++) g.push(rd(i*A.st,2)); return g; }
    var kick=warmer(fig,function(){ var s=sim(); return s.left() && s.step(120000); });

    function draw(){
      var A=ax(), g, rows, i, x, items, gc;
      W=measure(svg); frame(svg,W,H);
      items=mode==='haus'?[['line','l11t-ols','OLS'],['line','l11t-iv','2SLS']]:
        mode==='sarg'?[['line','l11t-iv','2SLS, z₁ and z₂'],['line','l11t-z1','z₁ alone'],['line','l11t-z2','z₂ alone']]:
        [['line','l11t-iv','2SLS, z₂ alone']];
      rows=key(S('g',null,svg),[['line','l11t-rej','rejection rate'],['line','l11t-nom','5% level']].concat(items,[['line','l11t-true','β = 1']]),mL,11,W-4);
      G.t1=16*rows+26; G.b1=G.t1+PH1; G.t2=G.b1+32; G.b2=G.t2+PH2; H=G.b2+42;
      svg.setAttribute('viewBox','0 0 '+W+' '+H);
      xs=lin(0,A.hi,mL+6,W-mR-6); y1=lin(0,100,G.b1,G.t1); y2=lin(YLO,YHI,G.b2,G.t2);
      g=S('g',null,svg);
      for(i=0;i<A.t.length;i++){
        x=C(xs(A.t[i]));
        line(g,x,G.t1,x,G.b1,'nf-grid'); line(g,x,G.t2,x,G.b2,'nf-grid'); line(g,x,G.b2,x,G.b2+4,'nf-ax');
        text(g,xs(A.t[i]),G.b2+17,tl(A.t[i]),null,'middle');
      }
      for(i=0;i<=4;i++){
        x=C(y1(25*i));
        line(g,mL,x,W-mR,x,i?'nf-grid':'nf-ax');
        text(g,mL-7,y1(25*i)+4,String(25*i),null,'end');
      }
      for(i=0;i<3;i++){ x=C(y2(1+0.5*i)); line(g,mL,x,W-mR,x,'nf-grid'); text(g,mL-7,y2(1+0.5*i)+4,tl(1+0.5*i),null,'end'); }
      line(g,mL,C(G.b2),W-mR,C(G.b2),'nf-ax');
      el.t1=text(g,mL,G.t1-9,'','nf-title','start');
      text(g,mL,G.t2-9,'median estimate of β','nf-title','start');
      text(g,(mL+W-mR)/2,G.b2+35,A.name,'nf-title','middle');
      line(g,mL,y1(5),W-mR,y1(5),'l11t-nom');
      line(g,mL,C(y2(1)),W-mR,C(y2(1)),'l11t-true');
      /* the guide at the current value runs through each panel, not across the title between them */
      el.g1=line(svg,0,G.t1,0,G.b1,'nf-guide'); el.g2=line(svg,0,G.t2,0,G.b2,'nf-guide');
      gc=clip(svg,mL,G.t1-6,W-mR-mL,PH1+12);
      el.rej=S('path',{'class':'l11t-rej'},gc);
      el.dots=S('g',{'class':'l11t-rdots'},gc);
      el.cur=S('circle',{r:4.5,'class':'l11t-cur'},gc);
      gc=clip(svg,mL,G.t2-2,W-mR-mL,PH2+4);
      el.lines={}; el.marks={};
      for(i=0;i<items.length;i++){
        x=items[i][1];
        el.lines[x]=S('path',{'class':x},gc);
        el.marks[x]=S('circle',{r:3.5,'class':x+' l11t-mark'},gc);
      }
      update();
    }
    /* the median lines: OLS and 2SLS for Hausman; 2SLS and the two one instrument slopes for Sargan */
    function series(r){
      if(mode==='haus') return {'l11t-ols':r.ols, 'l11t-iv':r.iv};
      if(mode==='sarg') return {'l11t-iv':r.iv, 'l11t-z1':r.iv1, 'l11t-z2':r.iv2};
      return {'l11t-iv':r.iv};
    }
    function update(){
      var A=ax(), gv=grid(), v=mode==='haus'?rho:gam, res, nul, pts=[], P={}, i, k, r, s, d, px, py, cls, R0;
      if(!el.rej) return;
      for(i=0;i<gv.length;i++){
        r=cell(gv[i]); s=series(r);
        pts.push([xs(gv[i]),y1(r.rej)]);
        for(k in s){ if(!P[k]) P[k]=[]; P[k].push([xs(gv[i]),y2(clamp(s[k],YLO-1,YHI+1))]); }
      }
      el.rej.setAttribute('d',poly(pts));
      while(el.dots.firstChild) el.dots.removeChild(el.dots.firstChild);
      for(i=0;i<pts.length;i++) S('circle',{cx:NF.R(pts[i][0]),cy:NF.R(pts[i][1]),r:2},el.dots);
      for(k in P) el.lines[k].setAttribute('d',poly(P[k]));
      res=cell(v); nul=cell(0); s=series(res);
      px=xs(v); py=y1(res.rej);
      at(el.cur,px,py);
      setLine(el.g1,C(px),G.t1,C(px),G.b1); setLine(el.g2,C(px),G.t2,C(px),G.b2);
      for(k in s){ d=s[k]; at(el.marks[k],px,y2(d)); el.marks[k].setAttribute('class',k+' l11t-mark'+(d<YLO||d>YHI?' nf-hide':'')); }
      el.t1.textContent=mode==='haus'?'percent of samples with h > 3.841':mode==='sarg'?'percent of samples with J > 3.841':'percent of samples with J > 3.841 (J = 0)';
      cls=mode==='sarg1';
      ST={test:mode==='haus'?'haus':'sarg', l:mode==='sarg'?2:1, rej:cls?0:rd(res.rej,1), size:cls?0:rd(nul.rej,1), meanstat:rd(res.mean,2),
          crit:cls?'none':3.841, mols:rd(res.ols,3), m2sls:rd(res.iv,3), miv1:mode==='haus'?null:rd(res.iv1,3), miv2:mode==='haus'?null:rd(res.iv2,3),
          bad:res.bad, jmax:res.jmax};
      R0='   N = '+n;
      if(out){
        if(mode==='haus') say(out,'Hausman, L = K = 1   ρ = '+rho.toFixed(2)+'   θ = '+th.toFixed(2)+R0+
          '\nh > 3.841 in '+ST.rej.toFixed(1)+'% of '+REPS+' samples   at ρ = 0: '+ST.size.toFixed(1)+'%'+
          '\nmean h '+ST.meanstat.toFixed(2)+' against E[χ²_{1}] = 1   critical value χ²_{1, 0.95} = 3.841'+
          '\nmedian β̂ '+fmt(ST.mols,3)+'   β̂_{2SLS} '+fmt(ST.m2sls,3)+'   gap '+fmt(ST.mols-ST.m2sls,3)+'   β = 1'+
          '\ndenominator ≤ 0 in '+ST.bad+' of '+REPS+' samples');
        else if(mode==='sarg') say(out,'Sargan, L = 2, K = 1   γ = '+gam.toFixed(2)+'   ρ = '+rho.toFixed(2)+'   θ = '+th.toFixed(2)+R0+
          '\nJ > 3.841 in '+ST.rej.toFixed(1)+'% of '+REPS+' samples   at γ = 0: '+ST.size.toFixed(1)+'%'+
          '\nmean J '+ST.meanstat.toFixed(2)+' against E[χ²_{1}] = 1   critical value χ²_{1, 0.95} = 3.841'+
          '\nmedian β̂_{2SLS} '+fmt(ST.m2sls,3)+'   z₁ alone '+fmt(ST.miv1,3)+'   z₂ alone '+fmt(ST.miv2,3)+'   β = 1'+
          '\nmedian OLS β̂ '+fmt(ST.mols,3));
        else say(out,'Sargan, L = K = 1, z₂ alone   γ = '+gam.toFixed(2)+'   ρ = '+rho.toFixed(2)+'   θ = '+th.toFixed(2)+R0+
          '\nJ = 0 in every sample, largest |J| '+sci(res.jmax)+': with L = K, δ̂ = 0'+
          '\nno test: χ²_{L − K} has no degrees of freedom'+
          '\nmedian β̂_{2SLS} '+fmt(ST.m2sls,3)+'   β = 1, yet nothing rejects'+
          '\nmedian OLS β̂ '+fmt(ST.mols,3));
      }
      kick();
      if(api) api.changed();
    }
    /* drag across the plot to move ρ (Hausman) or γ (Sargan), snapped to the slider's grid */
    function toX(px){
      var A=ax(), v=clamp(Math.round(xs.inv(px)/A.st)*A.st,0,A.hi), r=mode==='haus'?rr:rg;
      v=rd(v,2);
      if(r && v!==(mode==='haus'?rho:gam)) r.set(v);
    }
    svg.addEventListener('pointerdown',function(e){
      var p=local(svg,e,W,H);
      if(p[1]<G.t1-8 || p[1]>G.b2+8 || p[0]<mL-8 || p[0]>W-mR+8) return;
      drag=true; capture(svg,e); toX(p[0]);
    });
    svg.addEventListener('pointermove',function(e){ if(drag) toX(local(svg,e,W,H)[0]); });
    function stop(){ drag=false; }
    svg.addEventListener('pointerup',stop);
    svg.addEventListener('pointercancel',stop);
    /* Try it.
       get: test (haus or sarg), l (number of instruments: 1 for Hausman and for Sargan with z₂ alone, 2 for Sargan with z₁ and z₂),
            rho (ρ = Corr(u, r)), theta (first stage θ), gamma (γ = Corr(z₂, u), Sargan only), n (sample size N),
            rej (percent of the 4000 samples whose h or J exceeds the 5% critical value 3.841, to 0.1; 0 for Sargan with L = 1),
            size (the same at ρ = 0 for Hausman or γ = 0 for Sargan, with the other sliders as they are),
            meanstat (Monte Carlo mean of h or J, to 0.01; the χ²₁ mean is 1), crit (3.841, the string none for Sargan with L = 1),
            mols, m2sls (Monte Carlo medians of the OLS and 2SLS estimates of β = 1, to 0.001), miv1, miv2 (medians of the
            one instrument slopes with z₁ alone and with z₂ alone, Sargan only, else null), bad (Hausman samples whose
            avar̂(β̂_2SLS) − avar̂(β̂) is not positive; 0 by construction), news (New draws presses), moves (button, slider and drag changes).
       set: test (haus or sarg), l (1 or 2, Sargan only), rho, theta, gamma, n (snaps to the nearest stop), news. */
    api=NF.api({
      get:function(){
        return {test:ST.test, l:ST.l, rho:rho, theta:th, gamma:gam, n:n, rej:ST.rej, size:ST.size, meanstat:ST.meanstat, crit:ST.crit,
          mols:ST.mols, m2sls:ST.m2sls, miv1:ST.miv1, miv2:ST.miv2, bad:ST.bad, news:news, moves:moves};
      },
      set:function(st){
        var i, t='test' in st?String(st.test):(mode==='haus'?'haus':'sarg'), L='l' in st?+st.l:(mode==='sarg1'?1:2);
        if(t==='haus') NF.press(fig,'data-test','haus');
        else if(t==='sarg') NF.press(fig,'data-test',L===1?'sarg1':'sarg');
        if('rho' in st && rr && isFinite(+st.rho) && rd(clamp(+st.rho,0,0.9),2)!==rho) rr.set(+st.rho);
        if('theta' in st && rt && isFinite(+st.theta) && rd(clamp(+st.theta,0,1),2)!==th) rt.set(+st.theta);
        if('gamma' in st && rg && isFinite(+st.gamma) && rd(clamp(+st.gamma,0,0.4),2)!==gam) rg.set(+st.gamma);
        if('n' in st && isFinite(+st.n)){ i=nearest(NS,+st.n); if(i!==ni){ ni=i; n=NS[i]; moves++; if(rs) rs.show(i); update(); } }
        if('news' in st && nb){ i=0; while(news<+st.news && i++<20) nb.click(); }
      }
    });
    draw();
    watch(svg,draw);
    return api;
  });

  /* notes.js may have booted before this file loaded; start any L11 figure still waiting */
  if(window.initNoteFigures) window.initNoteFigures(document);
})();
