def LOW(al): return min(14,np.percentile(al[:120],97)+2)
ZOOM=1.03
import os,json,sys,numpy as np
def soft(q):
    a=np.array(q);h,w=a.shape[:2];x=np.minimum(np.arange(w),w-1-np.arange(w))/(w*.16);y=np.minimum(1,(h-1-np.arange(h))/(h*.04));f=np.clip(x,0,1)[None]*y[:,None];al=a[...,3].astype(float);al=np.where(al<215,np.clip(al-LOW(al),0,None),al);a[...,3]=np.where(al<215,al*f,al);return Image.fromarray(a)
from PIL import Image,ImageDraw,ImageFont,ImageFilter
PF=os.environ.get('REN','/tmp/ppl/ren/');out=sys.argv[1];CW=int(sys.argv[2]) if len(sys.argv)>2 else 560
C=[("temperate","Temperate"),("mountain","Mountain"),("cold_forest","Cold forest"),("grassland","Grassland"),("hot_dry","Hot and dry"),("hot_wet","Hot and wet")];J=["hunter","farmer","crafter","fisher","healer","keeper","elder","child"]
CH=int(CW*1.61);L=int(CW*.62);T=int(CW*.72);W=L+8*CW+int(CW*.2);H=T+6*CH+int(CW*.25);k=CW/560
im=Image.new('RGB',(W,H),(229,221,204));d=ImageDraw.Draw(im);f=lambda s,b=True:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif'+('-Bold' if b else '')+'.ttf',int(s*k));ink=(58,44,32)
d.text((int(60*k),int(56*k)),"The villagers",font=f(110),fill=ink);d.text((int(64*k),int(196*k)),"Eight walks of life in six climates. Forty-eight people, no two alike.",font=f(46,False),fill=(98,80,62))
for r in range(6): 
    y=T+(r+1)*CH-int(CH*.055); 
    if r%2==0: ImageDraw.Draw(im).rectangle((0,T+r*CH,W,T+(r+1)*CH),fill=(224,215,197))
for i,j in enumerate(J): d.text((L+int((i+.5)*CW),T-int(40*k)),j.capitalize(),font=f(48),fill=ink,anchor='mm')
for r,(c,n) in enumerate(C):
    d.text((int(60*k),T+int((r+.5)*CH)),n.replace(' and ','\nand ').replace('Cold forest','Cold\nforest'),font=f(48),fill=ink,anchor='lm')
    for i,j in enumerate(J):
        p=PF+j+'_'+c+'.png'
        if not os.path.exists(p): continue
        q=soft(Image.open(p).convert('RGBA'));g=CH*ZOOM/1200;q=q.resize((int(q.width*g),int(q.height*g)),Image.LANCZOS);im.paste(q,(L+int((i+.5)*CW-q.width/2),T+(r+1)*CH-int(q.height-CH*.0)),q)
im.save(out,quality=90);print(im.size)
