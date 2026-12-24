import os,time,json,subprocess as sp
O='/mnt/project-files/art/meshtailor_professions_2026-12-22/poses_rest/';N=[l['name'] for l in json.load(open('/tmp/ppl/bodies/people.json'))];run={};done={};t0=time.time()
while time.time()-t0<7100:
    for n in N:
        q=O+n+'.json'
        if n in run or len(run)>=3 or not os.path.exists(q): continue
        m=os.path.getmtime(q)
        if done.get(n)==m or time.time()-m<10: continue
        w='/tmp/ppl/rest_out/'+n+'.json'
        if n not in done and os.path.exists(w) and os.path.getmtime(w)>m: done[n]=m; continue
        done[n]=m; run[n]=sp.Popen(['bash','/tmp/ppl/one_rest.sh',n])
    for n in list(run):
        if run[n].poll() is not None: del run[n]
    time.sleep(4)
