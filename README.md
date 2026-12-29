# HeartCloud Live

问全班一个问题，比如「你希望明天的课堂多一点什么？」学生用手机或平板提交中文词语，大屏实时生成爱心形词云。同一个词出现得越多，字就越大。

[本地试一轮](#本地开发) · [批量测试](#测试提交) · [部署示例](#nginx-部署示例) · [常见问题](#常见问题)

**上课前请留意**　所有人共用同一个教室，大屏控制没有教师登录限制。建议在可信网络内使用，只向学生分享 `/student`。页面和提交记录都保存在后端内存里，重启服务会清空全部记录。需要留存时请先在大屏导出。

## 功能

- 学生端每次提交 1–15 个汉字。输入框会过滤英文、数字和标点。
- 大屏端实时展示爱心形词云
- WebSocket 实时同步提交内容
- 支持新建页面、切换页面、清空当前页面
- 词云会按词频自动调整大小

## 技术栈

- React
- Vite
- ECharts
- echarts-wordcloud
- Node.js
- Express
- WebSocket

## 本地开发

用支持内置 `fetch` 的 Node.js 版本（如 Node.js 22），在项目根目录安装依赖并启动前后端。

```bash
npm install
npm run dev
```

先在同一台电脑打开两个标签页。以下地址使用默认端口，若终端显示了其他前端端口，请相应替换。

1. 打开[大屏端](http://localhost:5173/screen)，在空白页等待提交。已有数据时可以点「+ 新建页面」保留上一轮结果。
2. 打开[学生端](http://localhost:5173/student)，依次提交「好奇」「快乐」「好奇」。
3. 回到大屏，确认「提交总数」为 3，「不同词语」为 2。点「导出词云图片」保存当前词云 PNG，点「导出匿名词频表」下载 CSV。表中只有「好奇」2 次和「快乐」1 次。
4. 切换到另一页后可单独导出这一页。空白页没有可导出的内容。点「清空」只会清除当前页的提交，已下载的文件仍可离线打开。

导出不附带提交编号、提交时间或设备信息。词语本身会按原文保留，请提醒学生不要填写姓名或其他个人信息。

`npm run dev` 会同时启动前端和后端。前端负责将 `/api` 和 `/ws` 转发到默认的 `http://localhost:3001`。手机上的 `localhost` 指向手机自身，课堂使用时请分享学生设备可以访问的站点地址，并在末尾加上 `/student`。

## 测试提交

本地服务运行时，另开一个终端，在项目根目录执行以下命令。脚本会尝试向 `http://localhost:3001/api/submit` **连续提交 50 个中文词语**，建议先在大屏新建一个测试页。

```bash
node test.js
```

对照终端的成功笔数和[大屏端](http://localhost:5173/screen)的新增提交数。脚本会写入当前页，重复执行会继续累加。

## 生产构建

打包前端静态文件：

```bash
npm run build
```

构建产物会生成在：

```text
dist/
```

生产环境需要同时部署两部分：

- `dist/`：由 Nginx 提供静态访问
- `server.js`：由 Node.js 运行，提供 API 和 WebSocket

## 启动后端

直接启动：

```bash
node server.js
```

推荐在服务器上用 PM2 守护进程：

```bash
npm install -g pm2
pm2 start server.js --name heartcloud-live
pm2 save
```

后端默认使用端口 `3001`，可通过 `PORT` 修改。以下是同机访问地址。

```text
http://127.0.0.1:3001
```

## Nginx 部署示例

假设前端 `dist/` 已经部署到 `/usr/share/nginx/html`，Nginx 可以配置为：

```nginx
server {
    listen       80;
    listen       [::]:80;
    server_name  _;
    root         /usr/share/nginx/html;
    index        index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    location /ws {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

更新配置后检查并重载：

```bash
nginx -t
systemctl reload nginx
```

## 常见问题

### 提交时报 405 Not Allowed

这是 Nginx 没有把 `/api/submit` 转发给 Node 后端导致的。确认 Nginx 配置里有：

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3001;
}
```

同时确认后端正在运行：

```bash
pm2 status
```

或：

```bash
ps aux | grep server.js
```

### 大屏不实时刷新

通常是 `/ws` 没有正确代理 WebSocket。确认 Nginx 配置里有：

```nginx
location /ws {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

### 提交总数和不同词语为什么不一样

「提交总数」计算当前页收到的每次提交，「不同词语」会合并重复的词。两项都按页面统计。开始下一轮时，点「+ 新建页面」即可保留本轮数据，之后可以切回来查看。

## API

- `GET /api/active-page`：获取当前活跃页面
- `GET /api/pages`：获取所有页面
- `GET /api/submissions/:pageId`：获取指定页面的提交数据
- `POST /api/submit` 提交中文词语，例如 `{"word":"好奇"}`
- `POST /api/new-page`：新建页面
- `POST /api/switch-page`：切换页面
- `POST /api/clear`：清空当前页面提交

## 项目结构

```text
heartcloud-live/
├── package.json
├── package-lock.json
├── server.js
├── test.js
├── index.html
├── vite.config.js
├── README.md
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── routes/
    │   ├── StudentPage.jsx
    │   └── ScreenPage.jsx
    ├── lib/
    │   ├── realtime.js
    │   └── wordUtils.js
    ├── components/
    │   └── HeartWordCloud.jsx
    └── styles/
        └── global.css
```
