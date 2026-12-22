# Logo DZ Météo : génère toutes les déclinaisons (site, Android, iOS, Google Play). pip install shapely pillow ; rsvg-convert
import re,json,math,subprocess,os,glob,io
ROOT=os.path.abspath(os.path.dirname(__file__)+'/../..')
from shapely.geometry import shape,Polygon,Point
from shapely.ops import unary_union
from PIL import Image,ImageDraw,ImageFont
g=json.load(open(ROOT+'/app/public/wilayas.geojson'))
u=unary_union([shape(f['geometry']).buffer(.05) for f in g['features']]).buffer(-.05)
if u.geom_type!='Polygon': u=max(u.geoms,key=lambda p:p.area)
u=u.simplify(.12).buffer(.35).buffer(-.35).simplify(.05)
def dz(cx,cy,h):
    P=[(x*math.cos(math.radians(28)),-y) for x,y in u.exterior.coords]
    xs,ys=zip(*P);s=h/(max(ys)-min(ys));mx=(max(xs)+min(xs))/2;my=(max(ys)+min(ys))/2
    return 'M'+'L'.join(f'{cx+(x-mx)*s:.1f} {cy+(y-my)*s:.1f}' for x,y in P)+'Z'
def cloud(x,y,s,f='url(#cl)'): # boîte 300x190
    return f'<g transform="translate({x} {y}) scale({s})"><path fill="{f}" d="M66 190a66 66 0 0 1-8-131.500a92 92 0 0 1 174-6.500a70 70 0 0 1 2 138z"/></g>'
H=400
d=dz(256,256,H); M=Polygon([tuple(map(float,p.split())) for p in re.findall(r'[-\d.]+ [-\d.]+',d)])
# contour lissé, moderne
def smooth(P,r): return P.buffer(r).buffer(-2*r).buffer(r)
G=smooth(M,9).simplify(.6)
def curve(P):
    c=list(P.exterior.coords)[:-1]; n=len(c); m=lambda a,b:((a[0]+b[0])/2,(a[1]+b[1])/2)
    st=m(c[-1],c[0]); o=f'M{st[0]:.1f} {st[1]:.1f}'
    for i in range(n): e=m(c[i],c[(i+1)%n]); o+=f'Q{c[i][0]:.1f} {c[i][1]:.1f} {e[0]:.1f} {e[1]:.1f}'
    return o+'Z'
gd=curve(G); sx,sy=302,196
D='''<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b6fe0"/><stop offset=".55" stop-color="#22418f"/><stop offset="1" stop-color="#121f47"/></linearGradient>
<linearGradient id="te" x1=".2" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#5fe6d6"/><stop offset=".5" stop-color="#2aa39c"/><stop offset="1" stop-color="#15706f"/></linearGradient>
<radialGradient id="sg" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#fff2a8"/><stop offset=".4" stop-color="#ffd03d"/><stop offset="1" stop-color="#ff8a1c"/></radialGradient>
<radialGradient id="hl"><stop offset=".4" stop-color="#ffe88a" stop-opacity=".9"/><stop offset=".68" stop-color="#ffd24a" stop-opacity=".4"/><stop offset="1" stop-color="#ffd24a" stop-opacity="0"/></radialGradient>
<linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dcebff" stop-opacity=".86"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="s2" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="7"/></filter>
<clipPath id="k"><path d="'''+gd+'''"/></clipPath></defs>'''
RAYS=lambda c,w=7:f'<g stroke="{c}" stroke-width="{w}" stroke-linecap="round">'+''.join(f'<path d="M{sx+68*math.cos(a):.1f} {sy+68*math.sin(a):.1f}L{sx+82*math.cos(a):.1f} {sy+82*math.sin(a):.1f}"/>' for a in [math.pi*i/8 for i in range(16)])+'</g>'
CL=lambda f:cloud(166,240,.62,f)
assert G.contains(Point(sx,sy).buffer(84)) # le soleil et ses rayons tiennent dans la carte
ART=(f'<path d="{gd}" transform="translate(0 16)" fill="#060d24" opacity=".5" filter="url(#sh)"/><path d="{gd}" fill="url(#te)"/>'
 f'<circle cx="{sx}" cy="{sy}" r="100" fill="url(#hl)" clip-path="url(#k)"/>'+RAYS('#fff0a0')+f'<circle cx="{sx}" cy="{sy}" r="54" fill="url(#sg)"/>'
 '<g transform="translate(0 9)" opacity=".45" filter="url(#s2)" clip-path="url(#k)">'+CL('#0b4a52')+'</g>'+CL('url(#cg)'))
MONO=(f'<defs><mask id="m"><rect width="512" height="512" fill="#fff"/><circle cx="{sx}" cy="{sy}" r="54" fill="#000"/>'+RAYS('#000',9)+'<g stroke="#000" stroke-width="30">'+CL('#000')+'</g></mask>'
 '<mask id="m2"><rect width="512" height="512" fill="#fff"/><g stroke="#000" stroke-width="30">'+CL('#000')+f'</g></mask></defs><path d="{gd}" fill="#fff" mask="url(#m)"/>'+CL('#fff')+f'<circle cx="{sx}" cy="{sy}" r="40" fill="#fff" mask="url(#m2)"/>')
def svg(b,w=512,h=512): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{D}{b}</svg>'
def png(b,out,W,H=None,vb=(512,512),alpha=True):
    r=subprocess.run(['rsvg-convert','-w',str(W),'-h',str(H or W)],input=svg(b,*vb).encode(),capture_output=True,check=True).stdout
    im=Image.open(io.BytesIO(r)); (im if alpha else im.convert('RGB')).save(out)
FULL='<rect width="512" height="512" fill="url(#bg)"/>'+ART
RND='<rect width="512" height="512" rx="112" fill="url(#bg)"/>'+ART
CIR='<circle cx="256" cy="256" r="256" fill="url(#bg)"/><g transform="translate(25.600 25.600) scale(.9)">'+ART+'</g>'
SAFE=lambda a:'<g transform="translate(112.640 112.640) scale(.56)">'+a+'</g>'
P=ROOT+'/app/public/'; R=ROOT+'/app/android/app/src/main/res/'; X=ROOT+'/app/ios/App/App/Assets.xcassets/'
open(P+'icon.svg','w').write(svg(RND))
png(RND,P+'icon-192.png',192); png(RND,P+'icon-512.png',512); png(FULL,P+'icon-maskable.png',512,alpha=False)
png(FULL,ROOT+'/store/icon-512.png',512,alpha=False)
for d,n in dict(mdpi=48,hdpi=72,xhdpi=96,xxhdpi=144,xxxhdpi=192).items():
    m=R+f'mipmap-{d}/'; f=n*108//48
    png(RND,m+'ic_launcher.png',n); png(CIR,m+'ic_launcher_round.png',n)
    png(SAFE(ART),m+'ic_launcher_foreground.png',f); png(SAFE(MONO),m+'ic_launcher_monochrome.png',f)
def splash(out):
    W,H=Image.open(out).size; s=min(W,H)*.34/512
    png(f'<rect width="{W}" height="{H}" fill="#0f1a33"/><g transform="translate({W/2-256*s} {H/2-256*s}) scale({s})">{ART}</g>',out,W,H,(W,H),False)
for f in glob.glob(R+'drawable*/splash.png')+glob.glob(X+'Splash.imageset/*.png'): splash(f)
png(FULL,X+'AppIcon.appiconset/AppIcon-512@2x.png',1024,alpha=False)
T=lambda y,s,c,w,t:f'<text x="452" y="{y}" font-family="DejaVu Sans" font-weight="{w}" font-size="{s}" fill="{c}">{t}</text>'
png('<rect width="1024" height="500" fill="url(#bg)"/><g transform="translate(20 38) scale(.83)">'+ART+'</g>'+T(228,78,'#fff','bold','DZ Météo')+T(284,24.5,'#dbe7ff','normal','La météo fiable sur 7 jours en Algérie')+T(330,23,'#4fd3ca','normal','Alertes · Radar · Mer · Vigilance'),ROOT+'/store/feature-graphic.png',1024,500,(1024,500),False)
