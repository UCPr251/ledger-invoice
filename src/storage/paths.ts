/**
 * 拒绝会逃出插件私有目录的相对路径
 * 只允许正斜杠分隔、不含 .. 的相对名
 */
export function assertRelativeStoragePath(path: string): void {
  if (!path) throw new Error("存储路径不能为空")
  if (path.startsWith("/") || path.startsWith("\\")) throw new Error(`非法存储路径: ${path}`)
  if (path.includes("..") || path.includes("\\")) throw new Error(`非法存储路径: ${path}`)
}
