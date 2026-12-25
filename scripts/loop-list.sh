for k in 1 2 3 4 5 6 7 8; do npx tsx scripts/test-list-index.mts 2>&1 | grep "toward the cap" | sort -u | cut -c1-190 | sed "s/^/LOOP $k /"; done
echo "FAIL on purpose, to show the log"; exit 1
