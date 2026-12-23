# render.py <name> <out.png> [samples] [height px] [face]
import bpy,sys,json,math,os,numpy as np
from mathutils import Vector,Matrix,noise
sys.path.insert(0,'/tmp/ppl'); import glb
NM,OUT=sys.argv[1:3]; SPP=int(sys.argv[3]) if len(sys.argv)>3 else 48; HP=int(sys.argv[4]) if len(sys.argv)>4 else 1000; FACE=len(sys.argv)>5
src=open('/mnt/project-files/art/tobb_showcase_2026-12-21/prop_scripts/scene.py').read(); a=src.index('# ---------- small node helpers'); b_=src.index("exec(open('/tmp/show/parts.py')")
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
exec(src[a:b_])   # (the node helpers of the showcase picture)
PF='/mnt/project-files/art/meshtailor_professions_2026-12-22/'; D='/tmp/ppl/sc'+os.environ.get('SET','')+'/'+NM+'/'; S=json.load(open(D+'scene.json')); who=[l for l in json.load(open('/tmp/ppl/bodies/people.json')) if l['name']==NM][0]
zu=lambda P:np.stack([np.asarray(P,float).reshape(-1,3)[:,0],-np.asarray(P,float).reshape(-1,3)[:,2],np.asarray(P,float).reshape(-1,3)[:,1]],1)
B=zu(S['B']); BT=np.array(S['BT']).reshape(-1,3)
def restof(p): j,b=glb.load(p); q=j['meshes'][0]['primitives'][0]['attributes']['POSITION']; return zu(glb.acc(j,b,q))
BR=restof('/tmp/ppl/bodies/'+NM+'.glb'); TR=restof('/mnt/project-files/art/villager_week/body/thumb_port_2026-12-20/glb/Tobb_body.glb')
def rnd(seed): return np.random.default_rng(abs(hash_(NM))+seed)
def hash_(s):
    h=7
    for c in s: h=(h*131+ord(c))%1000003
    return h
def mesh(n,V,T,uv=None,mat=None,rest=None,weld=None,smooth=True):
    V=np.asarray(V,float); T=np.asarray(T).reshape(-1,3); TU=T
    if weld is not None:
        _,fi,inv=np.unique(np.round(np.asarray(weld)*1e5).astype(np.int64),axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); T=inv[T]; ok=(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,2]!=T[:,0]); T=T[ok]; TU=TU[ok]; V=V[fi]; rest=np.asarray(rest)[fi] if rest is not None else None
    me=bpy.data.meshes.new(n); me.vertices.add(len(V)); me.vertices.foreach_set('co',V.astype(np.float32).ravel()); me.loops.add(T.size); me.loops.foreach_set('vertex_index',T.ravel().astype(np.int32)); me.polygons.add(len(T)); me.polygons.foreach_set('loop_start',np.arange(0,T.size,3,dtype=np.int32)); me.update(calc_edges=True)
    if uv is not None: l=me.uv_layers.new(name='UVMap'); U=np.asarray(uv,np.float32).reshape(-1,2).copy(); U[:,1]=1-U[:,1]; l.data.foreach_set('uv',U[TU.ravel()].ravel())
    if rest is not None: a=me.attributes.new('rest','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',np.asarray(rest,np.float32).ravel())
    me.polygons.foreach_set('use_smooth',np.full(len(T),smooth)); o=bpy.data.objects.new(n,me); sc.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o
def image(f,s,nc=False):
    A=np.fromfile(f,np.uint8).reshape(s,s,4)[::-1].astype(np.float32)/255; A[...,3]=1; i=bpy.data.images.new(os.path.basename(f),s,s,alpha=False); i.colorspace_settings.name='Non-Color' if nc else 'sRGB'; i.pixels.foreach_set(A.ravel()); i.update(); i.pack(); return i
# ---------- skin: painted by point; the places are Tobb's, and every body has the same points
g=lambda c,r:np.exp(-(((np.stack([np.abs(TR[:,0]),TR[:,1],TR[:,2]],1)-np.array(c))/np.array(r))**2).sum(1))
def tint(a,c,w): return a*(1-w[:,None])+np.asarray(c)*w[:,None]
sk=np.array(lin(tuple(who['skin'])))**1.18*.86; head=TR[:,2]>1.49
red=.8*(.55*g((.047,-.128,1.588),(.022,.03,.018))+.75*g((0,-.168,1.585),(.016,.02,.012))+.5*g((.085,-.04,1.6),(.02,.03,.04))); lip=np.clip(1.25*g((0,-.158,1.5595),(.023,.03,.0078)),0,1); lip=np.where(lip>.35,np.clip((lip-.35)/.25,0,1),0)
base=np.tile(sk,(len(B),1)); base=tint(base,sk*np.array([1.10,.62,.60]),np.clip(red,0,.55)); base=tint(base,sk*np.array([.92,.50,.50]),lip*(.75 if who['sex']!='man' else .6)); base=tint(base,sk*.5,.4*g((.0325,-.13,1.622),(.022,.03,.013))*head)
base=tint(base,sk*np.array([.85,.75,.70]),(np.abs(TR[:,0])>.47)*.4); base=tint(base,sk*.55,np.clip((.055-TR[:,2])/.05,0,1)*.45)
# an underwrap of plain linen on everyone, up to under the arms on women and children: nobody is bare under an open side
top_=1.33 if who['sex']!='man' or NM.startswith('child') else 1.03; uw=(TR[:,2]>.78)&(TR[:,2]<top_)&(np.abs(TR[:,0])<(.20 if top_>1.1 else .24)); base[uw]=np.array(lin((196,178,146)))
# skin under cloth lies a little in, so none shows at a crease (the tool hides it in the game: RigCore.covered)
if 'cov' in S:
    fn=np.cross(B[BT[:,1]]-B[BT[:,0]],B[BT[:,2]]-B[BT[:,0]]); vn=np.zeros_like(B); cv=np.array(S['cov'],float); w=np.ones(len(B))
    for k in range(3): np.add.at(vn,BT[:,k],fn); np.minimum.at(w,BT[:,k],cv)
    w[np.abs(TR[:,0])>.42]=0; vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12
    for _ in range(3):
        s_=np.zeros(len(B)); c_=np.zeros(len(B))
        for k in range(3): np.add.at(s_,BT[:,k],w[BT].mean(1)); np.add.at(c_,BT[:,k],1)
        w=np.minimum(w,s_/np.maximum(c_,1))
    BS=B-vn*.009*w[:,None]
else: BS=B
body=mesh('Body',BS,BT,rest=BR); at=body.data.color_attributes.new('skin','FLOAT_COLOR','POINT'); at.data.foreach_set('color',np.c_[base,np.ones(len(base))].astype(np.float32).ravel())
m,nt,b=mat('Skin'); r=rest_vec(nt); col=N(nt,'ShaderNodeVertexColor',layer_name='skin').outputs[0]; col=mix(nt,.45,col,ramp(nt,nz(nt,r,38,5,.6),[(.3,(.76,.74,.74)),(.7,(1.16,1.13,1.11))]),'MULTIPLY'); nt.links.new(col,b.inputs['Base Color'])
b.inputs['Subsurface Weight'].default_value=.18; b.inputs['Subsurface Radius'].default_value=(1,.35,.18); b.inputs['Subsurface Scale'].default_value=.006; b.inputs['Roughness'].default_value=.52; b.inputs['Specular IOR Level'].default_value=.4; nt.links.new(bump(nt,nz(nt,r,90,4,.6),.0012,.5),b.inputs['Normal']); body.data.materials.append(m)
q=body.modifiers.new('s','SUBSURF'); q.levels=q.render_levels=1
# ---------- eyes, fitted to the sockets, turned with the head
def rigid(A,C): a0,c0=A.mean(0),C.mean(0); U,_,Vt=np.linalg.svd((A-a0).T@(C-c0)); d=np.sign(np.linalg.det(Vt.T@U.T)); R=Vt.T@np.diag([1,1,d])@U.T; return R,c0-R@a0
hv=np.where((TR[:,2]>1.60)&(TR[:,1]<.05))[0]; HR,Ht=rigid(BR[hv],B[hv]); ax=np.abs(TR[:,0]); c0=(np.abs(ax-.0325)<.018)&(np.abs(TR[:,2]-1.6222)<.0175)&(TR[:,1]>-.127)&(TR[:,1]<-.105)
for sd in(1,-1):
    P=BR[c0&(np.sign(TR[:,0])==sd)]; k=np.linalg.lstsq(np.c_[2*P,np.ones(len(P))],(P**2).sum(1),rcond=None)[0]; c=k[:3]; rr=math.sqrt(max(1e-6,k[3]+(c**2).sum()))*.985
    n1,n2=48,32; V=[];F=[]
    for i in range(n2+1):
        for l in range(n1): th=math.pi*i/n2; ph=2*math.pi*l/n1; V.append((math.sin(th)*math.cos(ph),-math.cos(th),math.sin(th)*math.sin(ph)))
    for i in range(n2):
        for l in range(n1): w=(l+1)%n1; F+=[[i*n1+l,i*n1+w,(i+1)*n1+w],[i*n1+l,(i+1)*n1+w,(i+1)*n1+l]]
    V=np.array(V); m,nt,b=mat('Eye'); sp=N(nt,'ShaderNodeSeparateXYZ'); nt.links.new(rest_vec(nt),sp.inputs[0]); rad=math_(nt,'SQRT',math_(nt,'ADD',math_(nt,'POWER',sp.outputs[0],2.),math_(nt,'POWER',sp.outputs[2],2.)))
    ir=(.16,.075,.028) if who['climate'] not in('cold_forest',) else (.16,.22,.25); nt.links.new(ramp(nt,rad,[(0,(.003,.003,.003)),(.150,(.003,.003,.003)),(.175,ir),(.40,tuple(v*.45 for v in ir)),(.45,(.02,.012,.008)),(.49,(.45,.40,.37)),(1,(.55,.42,.38))]),b.inputs['Base Color']); b.inputs['Roughness'].default_value=.08; b.inputs['Coat Weight'].default_value=.6
    mesh('Eye',(V*rr+c)@HR.T+Ht,F,mat=m,rest=V)
# ---------- brows: single hairs grown on the skin, placed on Tobb's face and carried by the skin's own triangles
from mathutils.bvhtree import BVHTree
import random
tree=BVHTree.FromPolygons([tuple(p) for p in TR],[tuple(int(i) for i in t) for t in BT]); rng=random.Random(5+hash_(NM)); thick=(1.0 if who['sex']=='man' else .62)
HC={'dark brown':(.030,.016,.009),'brown':(.060,.032,.016),'chestnut':(.075,.034,.015),'black':(.010,.008,.007),'black brown':(.016,.010,.007),'auburn':(.095,.034,.013),'fair':(.30,.20,.10),'light brown':(.13,.078,.038),'red brown':(.11,.040,.016),'grey':(.33,.31,.29)}[who['hair']]
def frame(P,f): a,b,c=P[BT[f][0]],P[BT[f][1]],P[BT[f][2]]; e=b-a; X=e/np.linalg.norm(e); Z=np.cross(e,c-a); Z/=np.linalg.norm(Z); return np.stack([X,np.cross(Z,X),Z],1),(a+b+c)/3
def curves(name,L,r0,mt):
    K=len(L[0]); cu=bpy.data.hair_curves.new(name); cu.add_curves([K]*len(L)); P=np.asarray(L,np.float32); cu.attributes['position'].data.foreach_set('vector',P.ravel()) if 'position' in cu.attributes else cu.points.foreach_set('position',P.ravel()); ra=cu.attributes.get('radius') or cu.attributes.new('radius','FLOAT','POINT'); ra.data.foreach_set('value',np.tile(np.linspace(1,.2,K)*r0,len(L)).astype(np.float32)); cu.materials.append(mt); o=bpy.data.objects.new(name,cu); sc.collection.objects.link(o); return o
L=[]
for sd in(1,-1):
    for k in range(int(620*thick)):
        t=rng.random(); x=.0125+.047*t; z=1.6385+.0095*math.sin(min(1,t*1.25)*math.pi*.62)-.0075*max(0,t-.62)/.38+(rng.gauss(0,.0030*thick)*(1-.62*t))
        if rng.random()<.35*t**2: continue
        h=tree.ray_cast(Vector((sd*x,-.3,z)),Vector((0,1,0)))
        if not h[0]: continue
        p=np.array(h[0]); n=np.array(h[1]); n=n if n[1]<0 else -n; up=(1-t)*.95+.05-.45*max(0,t-.5); d=np.array([sd*(.55+.6*t),0,up+rng.gauss(0,.18)]); d-=n*(d@n); d/=np.linalg.norm(d); ln=.0075*(.7+.5*rng.random())*(1-.25*t); A,o0=frame(TR,h[2]); C,o1=frame(B,h[2])
        L.append([C@(A.T@(p-n*.0004+d*ln*s+n*(.0011*math.sin(s*2.4))-o0))+o1 for s in(0,.33,.66,1)])
m,nt,b=mat('Brow'); b.inputs['Base Color'].default_value=(*[v*.7 for v in HC],1); b.inputs['Roughness'].default_value=.55; curves('Brows',L,.00016,m)
# ---------- clothes
FURC=((.030,.017,.010),(.090,.052,.028),(.20,.125,.07))
def fur(o,name,ln,per,seed):
    P=np.array([v.co[:] for v in o.data.vertices]); T=np.array([p.vertices[:] for p in o.data.polygons]); a,b_,c=P[T[:,0]],P[T[:,1]],P[T[:,2]]; fn=np.cross(b_-a,c-a); ar=np.linalg.norm(fn,axis=1)/2; nn=fn/np.maximum(2*ar[:,None],1e-12); rg=rnd(seed); count=int(min(26000,ar.sum()*per)); f=rg.choice(len(T),count,p=ar/ar.sum()); u=rg.random((count,2)); s=u.sum(1)>1; u[s]=1-u[s]; p=a[f]+u[:,:1]*(b_[f]-a[f])+u[:,1:]*(c[f]-a[f]); n=nn[f]
    if 'cuff' in name.lower() and OVER:   # fur pressed flat under a cloak: no hair where the cloak lies within the hair's length
        keep=np.array([not any(t.ray_cast(Vector(p[i]-n[i]*.012),Vector(n[i]),.05)[0] for t in OVER) for i in range(count)]); p,n=p[keep],n[keep]; count=len(p)
    cl=np.array([[noise.noise(Vector(q*28)),noise.noise(Vector(q*28+7)),noise.noise(Vector(q*28+19))] for q in p]); lay=np.tile(np.array([0,0,-1.]),(count,1))
    if 'hood' in name.lower():   # round a face the fur is brushed outward, off the eyes
        lay=p-P.mean(0); lay[:,1]=-.25*np.abs(lay[:,2]); lay/=np.linalg.norm(lay,axis=1,keepdims=True)+1e-9; lay*=1.3
    dn=lay+(.55 if 'hood' in name.lower() else 1.1)*cl+.25*rg.normal(size=(count,3)); dn-=n*(dn*n).sum(1,keepdims=True); dn/=np.linalg.norm(dn,axis=1,keepdims=True)+1e-9; LL=ln*(.55+.75*rg.random(count))
    pts=np.stack([p-n*.0006+dn*(LL*t)[:,None]+n*(LL*(.55*t-.35*t*t))[:,None]+np.array([0,0,-1])*(.12*LL*t*t)[:,None] for t in(0,.25,.5,.75,1)],1); m,nt,b=mat(name); hi=N(nt,'ShaderNodeHairInfo'); nt.links.new(ramp(nt,hi.outputs['Random'],[(0,FURC[0]),(.55,FURC[1]),(1,FURC[2])]),b.inputs['Base Color']); b.inputs['Roughness'].default_value=.55; curves(name,pts,.00028,m)
from mathutils.bvhtree import BVHTree as _B
OVER=[_B.FromPolygons([Vector(v) for v in zu(l['P'])],[tuple(int(k) for k in t) for t in np.asarray(l['T']).reshape(-1,3)]) for l in S['L'] if 'cloak' in l['n']]
for i,l in enumerate(S['L']):
    m,nt,b=mat(l['n']); t=N(nt,'ShaderNodeTexImage'); t.image=image(D+f'{i}_c.raw',l['S']); t.interpolation='Cubic'; nt.links.new(t.outputs[0],b.inputs['Base Color']); isfur=l['cloth']=='fur'; b.inputs['Roughness'].default_value={'hide':.75,'leather':.62}.get(l['cloth'],.92); b.inputs['Specular IOR Level'].default_value=.25; b.inputs['Sheen Weight'].default_value=0 if l['cloth'] in('hide','leather') else .12
    if l.get('nrm'): t2=N(nt,'ShaderNodeTexImage'); t2.image=image(D+f'{i}_n.raw',l['S'],True); nm=N(nt,'ShaderNodeNormalMap'); nt.links.new(t2.outputs[0],nm.inputs['Color']); nt.links.new(nm.outputs[0],b.inputs['Normal'])
    P=zu(l['P']); R=zu(l['R']); o=mesh(l['n'],P,l['T'],uv=l['U'],mat=m,rest=R,weld=R)
    if isfur: fur(o,l['n']+' hairs',.026 if 'cape' not in l['n'] else .034,150000 if 'cape' not in l['n'] else 90000,i)
    if not l.get('trim'): q=o.modifiers.new('s','SUBSURF'); q.levels=q.render_levels=1
    q=o.modifiers.new('t','SOLIDIFY'); q.thickness=.0022 if not l['cloth'] in('hide','leather','felt') else .0032; q.offset=0
# ---------- hair and props, made in their own workshops, already in place
def bring(p,isH):
    if not os.path.exists(p): print('missing',p); return
    old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=p)
    if not isH: NEWP.update(o.name for o in bpy.data.objects if o not in old and o.type=='MESH')
    for o in [o for o in bpy.data.objects if o not in old and o.type=='MESH' and isH]:
        for m in o.data.materials:
            for x in m.node_tree.nodes:
                if x.type=='BSDF_PRINCIPLED': x.inputs['Roughness'].default_value=.55; x.inputs['Specular IOR Level'].default_value=.2
NEWP=set(); ZF=-.0085 if any(l.get('shoe') for l in S['L']) else 0; SET=os.environ.get('SET',''); bring(PF+'hair_posed'+SET+'/'+NM+'.glb',True); bring(PF+'props'+SET+'/'+NM+'.glb',False)
# (what stands on the ground stands where the soles do)
if ZF<0:
    bpy.context.view_layer.update()
    for q in [q for q in bpy.data.objects if q.type=='MESH' and q.name in NEWP]:
        if min((q.matrix_world@v.co).z for v in q.data.vertices)<.012: q.matrix_world=Matrix.Translation((0,0,ZF))@q.matrix_world
# ---------- light and camera
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.62,.60,.56,1); w.node_tree.nodes['Background'].inputs[1].default_value=.55
def area(p,e,s,c):
    l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=s; l.color=c; o=bpy.data.objects.new('l',l); sc.collection.objects.link(o); o.location=p; o.rotation_euler=(Vector((0,0,1.0))-o.location).to_track_quat('-Z','Y').to_euler()
area((-1.9,-2.7,4.5),330,1.7,(1,.93,.84)); area((3.0,-2.0,1.8),50,2.4,(.84,.90,1)); area((1.5,2.2,4.2),170,1.2,(1,.90,.78))
fl=mesh('Floor',[[-9,-9,ZF],[9,-9,ZF],[9,9,ZF],[-9,9,ZF]],[[0,1,2],[0,2,3]]); fl.is_shadow_catcher=True
sc.render.engine='CYCLES'; sc.cycles.samples=SPP; sc.cycles.use_denoising=True; sc.cycles.use_adaptive_sampling=True; sc.cycles.adaptive_threshold=.04; sc.cycles.max_bounces=5; sc.cycles.transparent_max_bounces=16; sc.render.film_transparent=True; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=-.05; sc.render.threads_mode='FIXED'; sc.render.threads=int(os.environ.get('THREADS','4'))
c=bpy.data.cameras.new('c'); c.sensor_fit='VERTICAL'; o=bpy.data.objects.new('c',c); sc.collection.objects.link(o); sc.camera=o; c.type='ORTHO'
FOOT=os.environ.get('FOOT')
if FOOT: c.ortho_scale=float(FOOT); at_=Vector((float((B[:,0].min()+B[:,0].max())/2),-.03,float(FOOT)/2-.05)); W=int(HP*1.0)
elif FACE: h0=B[hv].mean(0); c.ortho_scale=.42; at_=Vector(h0+np.array([0,0,-.02])); W=HP
else: W=int(HP*.86); up=.42 if NM in ('fisher_cold_forest',) else 0; HP0=HP; HP=int(HP*(2.3+up)/2.3); c.ortho_scale=2.3+up; at_=Vector((float((B[:,0].min()+B[:,0].max())/2),0,1.0+up/2))
az,el=math.radians(float(os.environ.get('AZ','-18'))),math.radians(6); o.location=at_+6*Vector((math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el))); o.rotation_euler=(at_-o.location).to_track_quat('-Z','Y').to_euler(); c.clip_end=50
sc.render.resolution_x=W; sc.render.resolution_y=HP; sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=OUT; bpy.ops.render.render(write_still=True); print('ok',OUT)
