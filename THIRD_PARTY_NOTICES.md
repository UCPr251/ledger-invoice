# Third-party notices · 第三方声明

账票本的项目许可见 [LICENSE](./LICENSE)。下列上游项目及依赖保留各自的版权和许可证。发布包中的 DEPENDENCIES.md 由构建工具根据实际打包的依赖生成。

The [project license](./LICENSE) applies to Ledger Invoice's own code. Third-party materials retain their original licenses. The release archive also includes DEPENDENCIES.md, generated from the dependencies included in the bundle.

## Project origins

The initial development template came from [SiYuan plugin sample for Vite and Vue](https://github.com/siyuan-note/plugin-sample-vite-vue).

### SiYuan plugin sample

```text
MIT License

Copyright (c) 2025 SiYuan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Additional notices

### pako and zlib

The JavaScript bundle includes compression routines from pako via pdf-lib.

```text
// (C) 1995-2013 Jean-loup Gailly and Mark Adler
// (C) 2014-2017 Vitaly Puzrin and Andrey Tupitsin
//
// This software is provided 'as-is', without any express or implied
// warranty. In no event will the authors be held liable for any damages
// arising from the use of this software.
//
// Permission is granted to anyone to use this software for any purpose,
// including commercial applications, and to alter it and redistribute it
// freely, subject to the following restrictions:
//
// 1. The origin of this software must not be misrepresented; you must not
//   claim that you wrote the original software. If you use this software
//   in a product, an acknowledgment in the product documentation would be
//   appreciated but is not required.
// 2. Altered source versions must be plainly marked as such, and must not be
//   misrepresented as being the original software.
// 3. This notice may not be removed or altered from any source distribution.
```

### PDF.js

Copyright 2024 Mozilla Foundation

PDF.js is bundled into this plugin. Its worker is copied from pdfjs-dist. The bundle is minified for use in SiYuan. See DEPENDENCIES.md in the release archive for the Apache License, Version 2.0, and for the other bundled dependency licenses.
