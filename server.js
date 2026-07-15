const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3444;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

function send404(res, msg = 'Not Found') {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(msg);
}

function sendError(res, code, msg) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(msg);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  
  // Support range requests for audio
  const fileSize = stat.size;
  const range = res.req ? res.req.headers.range : null;
  
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = end - start + 1;
    const stream = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
    });
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

const AUDIO_ROOTS = [
  '/Users/sundongzhe/Documents/孙彦日记1966音乐专辑',
  '/Users/sundongzhe/Documents/孙彦日记播客2',
  '/Users/sundongzhe/Documents/孙彦日记纯音乐',
  '/Users/sundongzhe/Documents/1966英文爵士歌曲',
];

function findAudioFile(filename) {
  for (const root of AUDIO_ROOTS) {
    const p = path.join(root, filename);
    if (fs.existsSync(p)) return p;
    // Try URL-decoded version
    const decoded = decodeURIComponent(filename);
    if (decoded !== filename) {
      const p2 = path.join(root, decoded);
      if (fs.existsSync(p2)) return p2;
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = decodeURIComponent(parsed.pathname);
  
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  
  // API: list collections
  if (pathname === '/api/collections') {
    const collections = [
      {
        id: 'album1966',
        title: '孙彦日记1966音乐专辑',
        dir: '/Users/sundongzhe/Documents/孙彦日记1966音乐专辑',
        description: '基于1966年日记创作的音乐作品',
        icon: '🎵',
        tracks: getTrackList('/Users/sundongzhe/Documents/孙彦日记1966音乐专辑'),
      },
      {
        id: 'podcast',
        title: '孙彦日记播客',
        dir: '/Users/sundongzhe/Documents/孙彦日记播客2',
        description: '播客节目，多语种诵读与讨论',
        icon: '🎙️',
        tracks: getTrackList('/Users/sundongzhe/Documents/孙彦日记播客2'),
      },
      {
        id: 'instrumental',
        title: '孙彦日记纯音乐',
        dir: '/Users/sundongzhe/Documents/孙彦日记纯音乐',
        description: '纯音乐与器乐作品',
        icon: '🎹',
        tracks: getTrackList('/Users/sundongzhe/Documents/孙彦日记纯音乐'),
      },
      {
        id: 'jazz1966',
        title: '1966英文爵士歌曲',
        dir: '/Users/sundongzhe/Documents/1966英文爵士歌曲',
        description: '英文爵士风格演绎1966日记',
        icon: '🎷',
        tracks: getTrackList('/Users/sundongzhe/Documents/1966英文爵士歌曲'),
      },
    ];
    
    // Only unique primary tracks (not variants)
    const simplified = collections.map(c => ({
      ...c,
      tracks: c.tracks.filter(t => !t.name.match(/\(\d+\)\./)),
    }));
    
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(simplified, null, 2));
    return;
  }
  
  // API: audio file
  if (pathname === '/api/audio') {
    const filename = parsed.query.file;
    if (!filename) return sendError(res, 400, 'Missing file parameter');
    const filePath = findAudioFile(filename);
    if (!filePath) {
      return sendError(res, 404, `Audio file not found: ${filename}`);
    }
    try {
      sendFile(res, filePath);
    } catch (e) {
      sendError(res, 500, e.message);
    }
    return;
  }
  
  // Serve static files
  let filePath = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  
  try {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      sendFile(res, filePath);
    } else {
      send404(res);
    }
  } catch (e) {
    send404(res);
  }
});

function getTrackList(dir) {
  try {
    const files = fs.readdirSync(dir);
    const audioExts = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac']);
    return files
      .filter(f => audioExts.has(path.extname(f).toLowerCase()))
      .filter(f => {
        const stat = fs.statSync(path.join(dir, f));
        return stat.size > 1000; // skip empty/tiny files
      })
      .map(f => {
        const basename = path.basename(f, path.extname(f));
        return {
          name: basename,
          filename: f,
          ext: path.extname(f),
          size: fs.statSync(path.join(dir, f)).size,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  } catch (e) {
    return [];
  }
}

server.listen(PORT, () => {
  console.log(`🎵 孙彦日记音乐计划 - 原型已启动`);
  console.log(`   http://localhost:${PORT}`);
  console.log(`   音频目录数: ${AUDIO_ROOTS.length}`);
  AUDIO_ROOTS.forEach(r => console.log(`   - ${r}`));
});
