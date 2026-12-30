// gate 兼容出口：repo-v1 读取已并入 ../waivers/read（按 schemaVersion 1/2 分派，gate/app 共用）。
export {
    readWaiverFile as readRepoV1File,
    type WaiverFileReadResult as RepoV1FileReadResult,
} from '../waivers/read'
