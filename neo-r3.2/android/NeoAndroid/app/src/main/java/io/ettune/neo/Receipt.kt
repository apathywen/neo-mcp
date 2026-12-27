package io.ettune.neo

data class Receipt(val requestId: String, val status: String, val verified: Boolean)

/** Only statuses are displayed. Passwords, cookies, paths and response bodies stay out of this model. */
fun receiptMessage(status: String): String = when (status) {
    "launch_verified" -> "已确认 Mac 应用在前台"
    "draft_saved" -> "已保存到 Neo 草稿箱，未发送"
    "stale_resource" -> "资料版本已变化，请重新搜索"
    "scope_denied", "revoked" -> "当前授权不可用"
    "offline" -> "设备离线，请检查连接"
    else -> "结果未确认，请用原编号核对，不要重复执行"
}
