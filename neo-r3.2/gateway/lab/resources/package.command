#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
mkdir -p output/hourly
out=$(mktemp -d "$PWD/output/hourly/R3.2-XXXXXXXX")
stage=$(mktemp -d "$PWD/output/lab-XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
zip -q "$out/Routa-R3.2-test.zip" lab/relay/{sites.mjs,sites-test.mjs,bindings.mjs,bindings-test.mjs,pairing.mjs,pairing-test.mjs,enrollment.mjs,enrollment-test.mjs,pair.html,pair-host.mjs,pair-recovery.mjs,restart-test.mjs,pair-ui-test.mjs,presence-test.mjs,reconnect-test.mjs,capacity-test.mjs,crash-test.mjs,receipt-test.mjs,watch-test.mjs,apps-test.mjs} gateway.html APP-DRAFTS.md iPhone/RoutaPhone/*.swift iPhone/Tests/{AppCommands,ReceiptCheck}.swift remote.mjs receipts.mjs receipts-test.mjs draft-inbox.mjs phone-link.mjs agent-flow.mjs social.mjs connect/{client,transport}.mjs iPhone/RoutaPhone.xcconfig iPhone/RoutaPhone.xcodeproj/project.pbxproj iPhone/build-simulator.command app-connectors-test.mjs grants-test.mjs connectors/directory-test.mjs connect/{grants.mjs,hub.mjs,protocol.mjs,mcp.mjs} remote.html lab/resources/{README.md,windows-agent.mjs,windows-agent-test.mjs,iphone-device-check.mjs,launch-check.mjs,launch-check-test.mjs,file-history-test.mjs,file-replan-test.mjs,file-demo.mjs,file-batch-test.mjs,file-draft-fixture.mjs,file-drafts.mjs,file-drafts-test.mjs,file-recipes/wechat.json,file-recipes/douyin.json,file-recipes/gmail.json,transfer-fixture.mjs,transfer-isolation-test.mjs,transfer-test.mjs,file-resume.mjs,file-resume-test.mjs,bound-files-test.mjs,registry.mjs,workspace.mjs,workspace-test.mjs,documents.mjs,documents-test.mjs,citations.mjs,citations-test.mjs,recheck.mjs,recheck-flow.mjs,recheck-test.mjs,revoke-audit.mjs,revoke-audit-test.mjs,resume.mjs,resume-test.mjs,recovery-test.mjs,price.mjs,price-test.mjs,price-cards.mjs,guidance.mjs,guidance-test.mjs,session-test.mjs,acceptance.mjs,acceptance-test.mjs,customer.mjs,customer-test.mjs,order-host.mjs,order-apps.json,order-test.mjs,integrated-test.mjs,verify-pack.mjs,patch.mjs,patch-test.mjs,document-grant.mjs,office.mjs,office-test.mjs,office-fixture.py,summary.mjs,summary-test.mjs,progress.mjs,progress-test.mjs,differences.mjs,differences-test.mjs,content.mjs,content-test.mjs,pdf.mjs,pdf-test.mjs,PDFExcerpt.swift,PDFFixture.swift,host.mjs,host-test.mjs,evidence.mjs,federation.mjs,test.mjs,package.command} connectors/{registry.mjs,test.mjs,protocol.mjs,recipe.mjs,outbox.mjs,process-recovery-test.mjs,protocol-test.mjs,protocol-mcp.mjs,queue-test.mjs,examples/follow.json,recipes/customer.json,recipes/content.json} office-reader.mjs windows-agent.mjs windows-agent-test.mjs linux-agent.mjs linux-agent-test.mjs iphone-device-check.mjs project-{jobs,suite,status,version}-test.mjs gateway.mjs relay.mjs routing.mjs permissions.mjs workflow.mjs tools.mjs web-controls.mjs direct.mjs project-{suite,jobs,status}.mjs phone-tools.mjs catalog.mjs package.json package-lock.json resource-fresh-test.mjs prepare-pilot.mjs verify-release.command roadmap.json NEO-ROADMAP.md Routa-Roadmap.html
unzip -q "$out/Routa-R3.2-test.zip" -d "$stage"
cd "$stage"
node lab/resources/price-cards.mjs tasks "$out/price-tasks.json"
node lab/resources/acceptance.mjs tasks "$out/ai-tasks.json"
result=0
node lab/resources/verify-pack.mjs "$out/compatibility.md" >"$out/tests.log" 2>&1 || result=$?
cd "$out"
echo "$out"
cat tests.log
[[ -s compatibility.md ]] || exit 1
files=(Routa-R3.2-test.zip tests.log compatibility.md ai-tasks.json price-tasks.json)
if [[ -s ai-simulation.json ]]; then
 files+=(ai-simulation.json)
else
 result=1
fi
shasum -a 256 "${files[@]}" > SHA256SUMS
shasum -a 256 -c SHA256SUMS
exit "$result"
