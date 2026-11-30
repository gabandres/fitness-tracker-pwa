#!/bin/zsh
# Run one S25 capture flow on a simulator and copy its screenshots to ~/ux-s25/shots/.
# usage: run.sh <udid> <flow.yaml> [-e K=V ...]
export JAVA_HOME=${JAVA_HOME:-$(/usr/libexec/java_home -v 17+ 2>/dev/null)}
export PATH=$JAVA_HOME/bin:$HOME/.maestro/bin:$PATH
D=${0:A:h}
U=$1; F=$2; shift 2
mkdir -p ~/ux-s25/shots ~/ux-s25/out
cd ~/ux-s25/out
maestro --device "$U" test --test-output-dir ~/ux-s25/out/last "$@" "$D/$F" 2>&1 | grep -v '^\s*$' | tail -40
rc=${pipestatus[1]}
# takeScreenshot paths are relative to the cwd (or the output dir, by Maestro version)
for root in ~/ux-s25/out ~/ux-s25/out/last; do
  (cd $root && find . -name '*.png' -newer $D/run.sh -not -path './last/*' -print0 2>/dev/null | while IFS= read -r -d '' p; do mkdir -p ~/ux-s25/shots/${p:h}; mv "$p" ~/ux-s25/shots/$p; done)
done
echo "rc=$rc shots=$(find ~/ux-s25/shots -name '*.png' | wc -l)"
