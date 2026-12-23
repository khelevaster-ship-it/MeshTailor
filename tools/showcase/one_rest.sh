# one_rest.sh <name>: drapes one person into the calm pose, tucks what shows through, writes people_rest/
n=$1; O=/mnt/project-files/art/meshtailor_professions_2026-12-22; export NODE_PATH=$(npm root -g); cd /tmp/ppl; c=${n#*_}; p=${n%%_*}; j=$p; [ $p = child ] && j=farmer
cp $O/poses_rest/$n.json rest_raw/pose_$n.json; cp $O/poses_rest/$n.glb rest_raw/pose_$n.glb 2>/dev/null
[ $p = elder ] && [ -z "$THROW" ] && THROW=R14
THROW=${THROW:-} PROP=rest_raw/pose_$n.glb node posedrape.js bodies/$n.glb /tmp/fs/jobs/gen${p}_${c}_${j}_villager.json rest_raw/pose_$n.json rest_raw/$n.json >> rest_drape.log 2>&1 && { [ $p != elder ] || node /tmp/shoe/us.js rest_raw/$n.json rest_raw/$n.json; } && node tuck.js rest_raw/$n.json rest_out/$n.json $([ $p = elder ] && echo 400) >> rest_tuck.log && node crookx.js rest_raw/pose_$n.glb rest_out/$n.json >> rest_prop.log 2>&1; mkdir -p $O/people_rest; node toglb.js rest_out/$n.json $O/people_rest/$n.glb
