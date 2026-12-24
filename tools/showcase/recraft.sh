# recraft.sh climate: makes the crafter's outfit again with the mended apron, hangs it in the calm pose, keeps the file times
c=$1; n=crafter_$c; cd /tmp/fs; node jobp.js gencrafter $c crafter villager >> /tmp/shoe/recraft.log 2>&1
node -e 'const fs=require("fs"),f=process.argv[1],j=JSON.parse(fs.readFileSync(f));j.o=j.o.filter(q=>!/^Hide |^Fur boot/.test(q.n));fs.writeFileSync(f,JSON.stringify(j))' /tmp/fs/jobs/gen${n}_crafter_villager.json
cd /tmp/ppl; R=rest_out/$n.json; touch -r $R /tmp/shoe/ref_$c; bash one_rest.sh $n; touch -r /tmp/shoe/ref_$c $R; rm -f rest_ren/$n.key; [ -f rest_ren/$n.png ] && touch -d 2020-01-02 rest_ren/$n.png
