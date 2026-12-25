#!/usr/bin/env python3
"""
Builds JT Routes, the typeface drawn from the JT logo, into assets/fonts/.

  JT-Routes-Color.ttf  the orange line built in (COLR v0); the rest takes the text colour
  JT-Routes.ttf        one colour, for apps without colour font support

Every letter is centre lines run as three parallel ones, by the logo's own
measures: 16 apart, 8 thick, corners of 12, 28 and 44, dots stepped at 45
degrees, and junctions that open the way the T's do. To change a letter, edit
its points in glyphs(). Coordinates have y downwards, 0 to 176.

Needs: pip install fonttools shapely
"""
import math
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union
from shapely import affinity
P=16;SW=4;DR=8;R0=28
def norm(v):l=math.hypot(*v);return(v[0]/l,v[1]/l)
def offs(pts,d,rs,closed=False):
  """one line of the bundle: the centre line moved d to the left of travel, corners kept concentric"""
  n=len(pts);seg=[]
  rng=range(n if closed else n-1)
  for i in rng:
    a,b=pts[i],pts[(i+1)%n];u=norm((b[0]-a[0],b[1]-a[1]));m=(u[1],-u[0])          # y down: left of travel
    seg.append(((a[0]+m[0]*d,a[1]+m[1]*d),(b[0]+m[0]*d,b[1]+m[1]*d),u))
  out=[] if closed else [seg[0][0]]
  for i in range(len(seg)) if closed else range(1,len(seg)):
    a,b=seg[i-1],seg[i];(x1,y1),_,u=a;(x2,y2),_,v=b
    cr=u[0]*v[1]-u[1]*v[0];t=((x2-x1)*v[1]-(y2-y1)*v[0])/cr;q=(x1+u[0]*t,y1+u[1]*t)
    base=rs[i if not closed else i]if isinstance(rs,(list,tuple)) else rs
    r=max(2,base+(d if cr>0 else -d));ang=math.acos(max(-1,min(1,u[0]*v[0]+u[1]*v[1])));T=r*math.tan(ang/2)
    s=(q[0]-u[0]*T,q[1]-u[1]*T);sg=1 if cr>0 else -1;c=(s[0]-sg*u[1]*r,s[1]+sg*u[0]*r);a0=math.atan2(s[1]-c[1],s[0]-c[0])
    N=max(6,int(ang/(math.pi/2)*28));out+=[(c[0]+r*math.cos(a0+sg*ang*k/N),c[1]+r*math.sin(a0+sg*ang*k/N)) for k in range(N+1)]
  if closed:out.append(out[0])
  else:out.append(seg[-1][1])
  return out
class G:
  def __init__(s,w):s.w=w;s.L=[];s.D=[]      # lines [pts,hot], dots
  def run(s,pts,a='dot',b='dot',r=R0,closed=False,hot=True,sa=1,sb=1):
    """a three-line stroke. End: 'dot' (staggered on 45 degrees) or 'join' (runs into another stroke)"""
    new=[]
    for d in(P,0,-P):
      l=offs(pts,d,r,closed)
      if not closed:
        for e,k,sg in((a,0,sa),(b,-1,sb)):
          p,q=(l[0],l[1]) if k==0 else (l[-1],l[-2]);u=norm((q[0]-p[0],q[1]-p[1]));
          m=(d*sg if e=='dot' else (0 if d==0 else 28));p=(p[0]+u[0]*m,p[1]+u[1]*m)
          if k==0:l[0]=p
          else:l[-1]=p
          if e=='dot':s.D.append((p,hot and d==P))
      new.append([l,hot and d==P])
    for e,p,q in((a,pts[0],pts[1]),(b,pts[-1],pts[-2])):
      if e=='join':s.L+=new;new=[];s.split(p,norm((q[0]-p[0],q[1]-p[1])))
    s.L+=new;return s
  def split(s,p,u):
    """the T of the logo: the nearest line opens and turns down both sides, the middle one meets the second line"""
    t=(-u[1],u[0]);c=(p[0]+16*u[0],p[1]+16*u[1])
    f=lambda a,b:(c[0]+a*u[0]+b*t[0],c[1]+a*u[1]+b*t[1]);cut=Polygon([f(-1,-28),f(1,-28),f(1,28),f(-1,28)]);out=[];hot=False
    for l,h in s.L:
      ls=LineString(l)
      if ls.intersection(cut).length>40:
        hot=hot or h;g=ls.difference(cut);gs=list(getattr(g,'geoms',[g]))
        if len(gs)>1 and l[0]==l[-1] and math.dist(gs[0].coords[0],gs[-1].coords[-1])<1e-6:gs=[LineString(list(gs[-1].coords)+list(gs[0].coords)[1:])]+gs[1:-1]
        out+=[[list(x.coords),h] for x in gs]
      else:out.append([l,h])
    s.L=out
    for sg in(1,-1):
      o=(p[0]+28*u[0]+28*sg*t[0],p[1]+28*u[1]+28*sg*t[1]);s.L.append([[(o[0]-12*math.cos(a)*u[0]-12*math.sin(a)*sg*t[0],o[1]-12*math.cos(a)*u[1]-12*math.sin(a)*sg*t[1]) for a in[math.pi/2*k/28 for k in range(29)]],hot])
  def dot(s,x,y,hot=False,r=DR):s.D.append(((x,y),hot,r));return s
  def line(s,pts,hot=False,dots=True):
    s.L.append([pts,hot])
    if dots:s.D+=[(pts[0],hot),(pts[-1],hot)]
    return s
  def trace(s):
    """a line keeps its colour from end to end, through every junction it turns at"""
    near=lambda p,q:math.dist(p,q)<.6;ch=True
    while ch:
      ch=False
      for a in s.L:
        for b in s.L:
          if a[1] and not b[1] and any(near(p,q) for p in(a[0][0],a[0][-1]) for q in(b[0][0],b[0][-1])):b[1]=True;ch=True
    s.D=[(d[0],d[1] or any(l[1] and (near(l[0][0],d[0]) or near(l[0][-1],d[0])) for l in s.L))+tuple(d[2:]) for d in s.D]
  def shapes(s):
    s.trace()
    ink=[];hot=[]
    for l,h in s.L:
      (hot if h else ink).append(LineString(l).buffer(SW,cap_style=2,join_style=1,quad_segs=8))
    for d in s.D:(hot if d[1] else ink).append(Point(d[0]).buffer(d[2] if len(d)>2 else DR,quad_segs=16))
    f=lambda a:unary_union(a).buffer(.15).buffer(-.15).simplify(.03) if a else Polygon()
    return f(ink),f(hot)
A,B,M=16,160,88;E=168;Z=8                        # rows; E and Z are where free ends sit
S=6
def glyphs():
  g={}
  def n(c,w):g[c]=G(w);return g[c]
  n('A',128).run([(16,E),(16,64),(64,16),(112,64),(112,E)],sa=-1,sb=-1);g['A'].run([(16,116),(112,116)],'join','join',hot=False)
  n('B',128).run([(16,16),(112,16),(112,160),(16,160)],closed=True,r=[S,R0,R0,S]).run([(16,88),(112,88)],'join','join',hot=False)
  n('C',128).run([(120,160),(16,160),(16,16),(120,16)],sa=-1,sb=-1)
  n('D',128).run([(16,16),(112,16),(112,160),(16,160)],closed=True,r=[S,R0,R0,S])
  n('E',128).run([(120,160),(16,160),(16,16),(120,16)],r=S,sa=-1,sb=-1).run([(16,88),(108,88)],'join','dot',hot=False)
  n('F',124).run([(16,E),(16,16),(116,16)],r=S,sa=-1,sb=-1).run([(16,88),(100,88)],'join','dot',hot=False)
  n('G',128).run([(60,92),(112,92),(112,160),(16,160),(16,16),(120,16)],sa=1,sb=-1)
  n('H',128).run([(16,E),(16,Z)],sa=-1,sb=1).run([(112,E),(112,Z)],hot=False,sa=-1,sb=1).run([(16,88),(112,88)],'join','join',hot=False)
  n('I',32).run([(16,E),(16,Z)],sa=-1,sb=1)
  n('J',120).run([(16,116),(16,160),(104,160),(104,Z)],sa=1,sb=1)
  kx=lambda x,w,m:[(w,Z),(w,88-(w-x)),(x,88),(w,88+(w-x)),(w,E)] if m else [(w,E),(w,88+(x-w)),(x,88),(w,88-(x-w)),(w,Z)]
  def reach(pts,r):q=G(0).run(pts,r=r,hot=False);xs=[p[0] for l,_ in q.L for p in l if abs(p[1]-88)<12];return min(xs),max(xs)
  x=70-reach(kx(70,112,1),18)[0]+32
  n('K',int(x+46+16)).run([(16,E),(16,Z)],sa=-1,sb=1).run(kx(x,x+46,1),hot=False,r=18,sa=-1,sb=1)
  n('L',116).run([(108,160),(16,160),(16,Z)],r=S,sa=-1,sb=1)
  n('M',176).run([(16,E),(16,16),(160,16),(160,E)],sa=-1,sb=-1).run([(88,16),(88,E)],'join','dot',hot=False,sb=1)
  n('N',128).run([(16,E),(16,16),(112,16),(112,E)],sa=-1,sb=-1)
  n('O',128).run([(16,16),(112,16),(112,160),(16,160)],closed=True)
  n('P',128).run([(16,E),(16,16),(112,16),(112,100),(16,100)],'dot','join',r=[0,S,R0,R0],sa=-1)
  n('Q',144).run([(16,16),(128,16),(128,160),(16,160)],closed=True).run([(72,160),(72,212)],'join','dot',hot=False)
  n('R',140).run([(16,E),(16,16),(108,16),(108,122),(124,138),(124,E)],r=[0,S,R0,14,14],sa=-1,sb=-1).run([(16,92),(108,92)],'join','join',hot=False)
  n('S',128).run([(8,160),(112,160),(112,88),(16,88),(16,16),(120,16)],sa=1,sb=-1)
  n('T',144).run([(6,16),(138,16)],sa=-1,sb=-1).run([(72,16),(72,E)],'join','dot',hot=False,sb=1)
  n('U',128).run([(112,Z),(112,160),(16,160),(16,Z)],sa=-1,sb=-1)
  n('V',128).run([(112,Z),(112,112),(64,160),(16,112),(16,Z)],sa=-1,sb=-1)
  n('W',176).run([(160,Z),(160,160),(16,160),(16,Z)],sa=-1,sb=-1).run([(88,160),(88,Z)],'join','dot',hot=False,sb=1)
  a=reach(kx(56,16,0),16)[1]
  n('X',int(2*a)).run(kx(56,16,0),r=16,sa=-1,sb=1).run(kx(2*a-56,2*a-16,1),r=16,hot=False,sa=-1,sb=1)
  n('Y',144).run([(128,Z),(128,88),(16,88),(16,Z)],sa=-1,sb=-1).run([(72,88),(72,E)],'join','dot',hot=False,sb=1)
  n('Z',128).run([(8,16),(112,16),(16,160),(120,160)],r=20,sa=1,sb=1)
  g['0']=G(116).run([(16,16),(100,16),(100,160),(16,160)],closed=True)
  n('1',76).run([(4,16),(60,16),(60,E)],r=S+6,sa=1,sb=-1)
  n('2',128).run([(8,16),(112,16),(112,88),(16,88),(16,160),(120,160)],sa=-1,sb=1)
  n('3',128).run([(8,16),(112,16),(112,160),(8,160)],sa=-1,sb=-1).run([(112,88),(32,88)],'join','dot',hot=False)
  n('4',128).run([(112,E),(112,Z)],hot=False,sa=-1,sb=1).run([(112,104),(16,104),(16,Z)],'join','dot',sb=-1)
  n('5',128).run([(8,160),(112,160),(112,88),(16,88),(16,16),(120,16)],r=[0,R0,R0,S,S],sa=1,sb=-1)
  n('6',128).run([(16,88),(112,88),(112,160),(16,160),(16,16),(120,16)],'join','dot',sb=-1)
  n('7',120).run([(8,16),(104,16),(104,E)],sa=-1,sb=-1)
  n('8',128).run([(16,16),(112,16),(112,160),(16,160)],closed=True).run([(16,88),(112,88)],'join','join',hot=False)
  n('9',128).run([(112,88),(16,88),(16,16),(112,16),(112,160),(8,160)],'join','dot',sb=-1)
  n('.',20).dot(10,166,True,10);n(':',20).dot(10,60,False,10).dot(10,166,True,10);n(',',20).line([(14,160),(2,184)],True,False).dot(14,160,True,10)
  n('-',64).line([(4,88),(60,88)],True);n("'",12).line([(6,8),(6,44)],True)
  n('!',32).run([(16,116),(16,Z)],sa=-1,sb=1).dot(16,164,False,10)
  n('?',128).run([(8,16),(112,16),(112,88),(56,88),(56,124)],r=[0,R0,R0,R0],sa=-1,sb=-1).dot(56,166,False,10)
  n('/',96).run([(8,E),(88,Z)],hot=True,sa=-1,sb=1);n('+',96).line([(48,40),(48,136)],False).line([(0,88),(96,88)],True)
  for c,b,x in(('Á','A',64),('É','E',64),('Í','I',16),('Ó','O',64),('Ú','U',64)):
    q=G(g[b].w);q.L=list(g[b].L);q.D=list(g[b].D);q.line([(x-10,-30),(x+16,-56)],True);g[c]=q
  q=G(128);q.L=list(g['U'].L);q.D=list(g['U'].D);g['Ü']=q.dot(40,-36,True).dot(88,-36,True)
  q=G(128);q.L=list(g['N'].L);q.D=list(g['N'].D);g['Ñ']=q.line([(28,-34),(100,-34)],True)
  for c,b in(('¡','!'),('¿','?')):
    q=G(g[b].w);f=lambda p:(g[b].w-p[0],176-p[1]);q.L=[[[f(p) for p in l],h] for l,h in g[b].L];q.D=[(f(d[0]),)+tuple(d[1:]) for d in g[b].D];g[c]=q
  return g
if __name__=='__main__':
  from fontTools.fontBuilder import FontBuilder
  from fontTools.pens.ttGlyphPen import TTGlyphPen
  from fontTools.agl import UV2AGL
  from fontTools.colorLib.builder import buildCOLR,buildCPAL
  K=700/184;SB=20;GG=glyphs();import json
  def pen(sh,dx):
    p=TTGlyphPen(None)
    for poly in(getattr(sh,'geoms',[sh]) if not sh.is_empty else []):
      if poly.area<1:continue
      for i,ring in enumerate([poly.exterior]+list(poly.interiors)):
        c=list(ring.coords)[:-1];ccw=ring.is_ccw
        # font space flips y; outside clockwise, holes the other way
        c=[(round((x+dx)*K),round((180-y)*K)) for x,y in c];want=(i>0)
        if (not ccw)!=want:c=c[::-1]
        c=[q for j,q in enumerate(c) if q!=c[j-1]]
        p.moveTo(c[0]);[p.lineTo(q) for q in c[1:]];p.closePath()
    return p.glyph()
  for color in(False,True):
    order=['.notdef','space'];gl={};adv={};cm={32:'space',160:'space'};lay={}
    gl['.notdef']=pen(box(0,0,60,176).difference(box(8,8,52,168)),SB);adv['.notdef']=round((60+2*SB)*K);gl['space']=TTGlyphPen(None).glyph();adv['space']=round(84*K)
    for c,q in GG.items():
      nm=UV2AGL.get(ord(c),'uni%04X'%ord(c));ink,hot=q.shapes();order.append(nm);cm[ord(c)]=nm
      if c.lower()!=c:cm[ord(c.lower())]=nm
      gl[nm]=pen(unary_union([ink,hot]),SB);adv[nm]=round((q.w+2*SB)*K)
      if color:
        L=[]
        for s,sh,pal in(('.ink',ink,0xFFFF),('.hot',hot,0)):
          if not sh.is_empty:order.append(nm+s);gl[nm+s]=pen(sh,SB);adv[nm+s]=adv[nm];L.append((nm+s,pal))
        lay[nm]=L
    cm[0x2019]=cm[39];cm[0x2013]=cm[45]
    fb=FontBuilder(1000,isTTF=True);fb.setupGlyphOrder(order);fb.setupCharacterMap(cm);fb.setupGlyf(gl)
    gf=fb.font['glyf'];fb.setupHorizontalMetrics({n:(adv[n],getattr(gf[n],'xMin',0) if gf[n].numberOfContours else 0) for n in order})
    fb.setupHorizontalHeader(ascent=940,descent=-200);fam='JT Routes'+(' Color' if color else '')
    fb.setupNameTable(dict(familyName=fam,styleName='Regular',uniqueFontIdentifier=fam+' 1.0',fullName=fam,psName=fam.replace(' ','')+'-Regular',version='Version 1.000',copyright='Juan Tubert, 2026'))
    fb.setupOS2(sTypoAscender=940,sTypoDescender=-200,sTypoLineGap=0,usWinAscent=940,usWinDescent=220,sCapHeight=670,sxHeight=670);fb.setupPost()
    if color:fb.font['COLR']=buildCOLR(lay,version=0);fb.font['CPAL']=buildCPAL([[(1,74/255,28/255,1)]])
    import os;fn=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'assets','fonts',fam.replace(' ','-')+'.ttf');fb.save(fn);print(fn,os.path.getsize(fn),len(cm),'characters')
