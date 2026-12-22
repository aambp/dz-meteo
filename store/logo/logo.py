# Logo DZ Météo : génère toutes les déclinaisons (site, Android, iOS, Google Play). pip install shapely pillow ; rsvg-convert
import json,math,subprocess,os,glob,io
ROOT=os.path.abspath(os.path.dirname(__file__)+'/../..')
from shapely.geometry import shape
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
D='''<defs>
<linearGradient id="bg" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#2f56a8"/><stop offset="1" stop-color="#13224a"/></linearGradient>
<linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd766"/><stop offset="1" stop-color="#ff9f2e"/></linearGradient>
<linearGradient id="cl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d7e6fb"/></linearGradient>
<linearGradient id="te" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3cc4bb"/><stop offset="1" stop-color="#1f8780"/></linearGradient>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2f66"/><stop offset=".75" stop-color="#3f6cc0"/></linearGradient></defs>'''
def cloud(x,y,s,f='url(#cl)'): # boîte 300x190
    return f'<g transform="translate({x} {y}) scale({s})"><path fill="{f}" d="M66 190a66 66 0 0 1-8-131.500a92 92 0 0 1 174-6.500a70 70 0 0 1 2 138z"/></g>'

ART=f'<path d="{dz(256,256,372)}" fill="url(#te)" stroke="#7fe3dc" stroke-width="5" stroke-linejoin="round"/><circle cx="302" cy="206" r="70" fill="url(#sun)"/>'+cloud(124,212,.82)
MONO=f'<defs><mask id="m"><rect width="512" height="512" fill="#fff"/><g fill="#000" stroke="#000" stroke-width="26">'+'<circle cx="302" cy="206" r="70"/>'+cloud(124,212,.82,'#000')+f'</g></mask></defs><path d="{dz(256,256,372)}" fill="#fff" mask="url(#m)"/><circle cx="302" cy="206" r="70" fill="#fff"/><g stroke="#000" stroke-width="0">'+cloud(124,212,.82,'#fff')+'</g>'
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
