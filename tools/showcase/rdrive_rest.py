# the at-rest page: shoes on, painted in the Stone Age cloth, rendered, for each person whose drape, props and hair are there
import os,json,time,subprocess as sp
O='/mnt/project-files/art/meshtailor_professions_2026-12-22/';N=[l['name'] for l in json.load(open('/tmp/ppl/bodies/people.json'))];t0=time.time();log=open('/tmp/ppl/rdrive_rest.log','a',1);env=dict(os.environ,SET='_rest',AGE='stone')
def mt(p): return os.path.getmtime(p) if os.path.exists(p) else 0
while time.time()-t0<7100:
    for n in sorted(N,key=lambda q:mt('/tmp/ppl/rest_ren/'+q+'.png')):
        a,b,c=mt('/tmp/ppl/rest_out/'+n+'.json'),mt(O+'props_rest/'+n+'.glb'),mt(O+'hair_posed_rest/'+n+'.glb')
        if not a or not b or (not c and "cold_forest" not in n) or min(b,c or 9e18)<a or time.time()-max(a,b,c)<8: continue
        w='/tmp/ppl/rest_ren/'+n+'.png'; claim='/tmp/ppl/claimr_'+n; key=repr((a,b,c)); kf='/tmp/ppl/rest_ren/'+n+'.key'
        if os.path.exists(kf) and open(kf).read()==key: continue
        if time.time()-mt(claim)<600: continue
        open(claim,'w').close(); t=time.time(); err=''
        for cmd in (['node','/tmp/shoe/dress48.js','/tmp/ppl/rest_out','/tmp/ppl/rest_shod',n],['node','/tmp/ppl/paint.js',n,'/tmp/ppl/rest_shod/'+n+'.json','/tmp/ppl/sc_rest/'+n],['python3','/tmp/ppl/render.py',n,'/tmp/ppl/t/'+n+'_rest.png','40','1200']):
            r=sp.run(cmd,capture_output=True,text=True,env=env)
            if r.returncode: err=r.stderr[-300:]; break
            if cmd[1].endswith('dress48.js'): log.write(r.stdout)
        if not err and os.path.exists('/tmp/ppl/t/'+n+'_rest.png'): os.replace('/tmp/ppl/t/'+n+'_rest.png',w); open(kf,'w').write(key)
        log.write(f'{n} {time.time()-t:.0f}s {err}\n'); os.system('rm -rf /tmp/ppl/sc_rest/'+n+' '+claim); break
    else: time.sleep(5)
