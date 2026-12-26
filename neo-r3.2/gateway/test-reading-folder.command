#!/bin/zsh
set -eu
cd "${0:A:h}"
export NEO_TEST_READING=$(mktemp -d)
trap 'rm -rf "$NEO_TEST_READING"' EXIT
export NEO_APP_EXEC="$NEO_TEST_READING/picker"
mkdir "$NEO_TEST_READING/共享样本"
cat > "$NEO_APP_EXEC" <<'JS'
#!/usr/bin/env node
if(process.argv[2]!=='phone-controls'||process.argv[3]!=='chooseReadingFolder')process.exit(1)
console.log(JSON.stringify({ok:true,path:process.env.NEO_TEST_READING+'/共享样本'}))
JS
chmod +x "$NEO_APP_EXEC"
node folder-test.mjs
npm run test:connect
