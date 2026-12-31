#!/bin/sh
# Mencetak id run merge queue yang sudah meluluskan commit ini, atau baris
# kosong. Merge queue menguji commit yang persis sama dengan yang kemudian
# di-push ke develop, jadi run kedua tidak menguji apa pun yang baru.
#
#   queue-tested.sh <sha>
#
# Setiap keraguan (API gagal, push langsung, job belum selesai atau gagal)
# menghasilkan baris kosong, sehingga CI penuh tetap berjalan.
set -u

sha=$1
repo=${GITHUB_REPOSITORY:?}

# Diperiksa per job, bukan status run: merge terjadi begitu semua job lulus,
# kadang beberapa detik sebelum run-nya sendiri ditandai selesai.
run=$(gh api "repos/$repo/actions/workflows/ci.yml/runs?head_sha=$sha&event=merge_group&per_page=1" \
  --jq '.workflow_runs[0].id // empty') || run=
[ -n "$run" ] || { echo; exit 0; }

passed=$(gh api "repos/$repo/actions/runs/$run/jobs?per_page=100" --jq '
  [.jobs[] | select(.conclusion == "success") | .name] as $ok
  | ["Checks", "Build and Check", "Test (1/3)", "Test (2/3)", "Test (3/3)"] - $ok
  | length == 0') || passed=false
if [ "$passed" = true ]; then echo "$run"; else echo; fi
