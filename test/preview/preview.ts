import "@/styles/index.scss"
import { mountLedger } from "@/app/mount.ts"
import { localToday } from "@/domain/bills/dates.ts"
import { BookLibrary } from "@/storage/books.ts"
import { MemoryStorage } from "../support/memory.ts"
import { demoLibrary } from "./sample.ts"

const params = new URLSearchParams(location.search)
if (params.has("dark")) document.documentElement.dataset.themeMode = "dark"
const library = params.has("empty")
  ? new BookLibrary(new MemoryStorage())
  : await demoLibrary(localToday().slice(0, 7))
mountLedger(document.querySelector("#preview")!, { mobile: params.has("mobile"), library })
