for k in 1 2 3; do for s in 569433 159131 916166; do LIST_SEED=$s npx tsx scripts/test-list-index.mts 2>&1 | grep "toward the cap" | sort -u | cut -c1-190 | sed "s/^/LOOP $s $k /;s/a member.*them//"; done; done
echo "FAIL on purpose, to show the log"; exit 1
