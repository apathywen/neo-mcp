package io.ettune.neo

import android.os.Bundle
import android.widget.TextView
import androidx.activity.ComponentActivity

class MainActivity : ComponentActivity() {
    override fun onCreate(state: Bundle?) { super.onCreate(state); setContentView(TextView(this).apply {
        text = "Neo\n\n连接 AI、Mac 和手机设备，返回可验证回执。\nAndroid 客户端骨架已就绪。"
        textSize = 22f; setPadding(48, 96, 48, 48)
    }) }
}
