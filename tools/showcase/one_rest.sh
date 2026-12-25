# one_rest.sh <name>: one person's outfit hung in the calm pose by the tool (tools/hang_in_pose.js), then written to people_rest/
n=$1; O=/mnt/project-files/art/meshtailor_professions_2026-12-22; W=/tmp/ppl; MT=$(cd "$(dirname "$0")/../.." && pwd); mkdir -p $W/rest_out $O/people_rest
node $MT/tools/hang_in_pose.js $O/bodies/$n.glb $W/jobs/$n.json $O/poses_rest/$n.json $W/rest_out/$n.json $O/poses_rest/$n.glb && node $MT/tools/showcase/toglb.js $W/rest_out/$n.json $O/people_rest/$n.glb
