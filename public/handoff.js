export function handoffText(d,command){
 const dir='./'+d.full_code;
 return [
 `请按顺序更新 PRD（${d.full_code}）：`,
 `1. 运行 ${command} guide 获取最新 PRD 结构规范与字段示例（不要猜测格式）。按受影响项维护六章，小改不强补旧文。`,
 `2. 运行 ${command} pull ${d.full_code} --out ${dir}，保留原 draft.json 与 annotations.json，另存 next.json；保留块、锚点和版本锁。图片区域 x/y/w/h 为原图 0～1 归一化坐标（左上角与宽高），旧 x/y 为单点；按百分比定位，不自动裁图。多 Tab 按功能模块拆 card + block 并填 focus.tab。`,
 `3. 逐项写 handling.json（id、action、reason、evidence；明确换图用 replace_image=true，规则变化用 rule_changed=true 并写 acceptance）。另写 review.json：{"baseCode":"${d.full_code}","handling":<handling.json数组>}。未知语义交原复核岗。`,
 `4. 发布前运行 ${command} check ${dir}/draft.json ${dir}/next.json ${dir}/annotations.json ${dir}/handling.json；处理确定性矛盾后运行 ${command} publish ${dir}/next.json --base-rev R${d.rev} --review ${dir}/review.json 校验并发布新轮次；若报错请按提示修正后再发。`,
 `5. 确认发布成功后，先运行 ${command} list --project ${d.project_code}，再运行 ${command} pull <新编号> --out ${dir}-readback 回读并核对新稿与图片，取输出 readback 指纹。确认后运行 ${command} resolve ${d.full_code} --ids <已处理的批注ID,逗号分隔> --note "<处理结论>" --readback <回读指纹>，未采纳或待核项不销项，不批量清空，并把新链接发回 Multica 审阅。`
 ].join('\n');
}
