export const HEADER_READ_BYTES = 64;

export type MagicFormatId =
  | 'png'
  | 'jpeg'
  | 'gif'
  | 'webp'
  | 'pdf'
  | 'zip'
  | 'gzip'
  | '7z'
  | 'rar'
  | 'elf'
  | 'mp3'
  | 'mp4'
  | 'wav'
  | 'sqlite';

export interface SignatureCondition {
  offset: number;
  bytes: number[];
  /** 与 bytes 等长；仅检查掩码为 0xFF 的位，用于帧同步等存在可变位的签名。 */
  mask?: number[];
  description: string;
}

export interface SignatureRule extends SignatureCondition {
  /** 主签名命中后还必须满足的关联条件，例如 RIFF 容器中的 WEBP / WAVE 标记。 */
  also?: SignatureCondition[];
}

export interface MagicFormat {
  id: MagicFormatId;
  name: string;
  extensions: string[];
  mimeType: string;
  signatures: SignatureRule[];
  note?: string;
}

const ascii = (value: string): number[] =>
  Array.from(value, (character) => character.charCodeAt(0));

export const MAGIC_FORMATS: MagicFormat[] = [
  {
    id: 'png',
    name: 'PNG 图像',
    extensions: ['png'],
    mimeType: 'image/png',
    signatures: [
      {
        offset: 0,
        bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        description: 'PNG 标准文件签名',
      },
    ],
  },
  {
    id: 'jpeg',
    name: 'JPEG 图像',
    extensions: ['jpg', 'jpeg', 'jpe', 'jfif'],
    mimeType: 'image/jpeg',
    signatures: [
      {
        offset: 0,
        bytes: [0xff, 0xd8],
        description: 'JPEG 图像起始标记 SOI',
      },
    ],
  },
  {
    id: 'gif',
    name: 'GIF 图像',
    extensions: ['gif'],
    mimeType: 'image/gif',
    signatures: [
      {
        offset: 0,
        bytes: ascii('GIF87a'),
        description: 'GIF87a 文件头',
      },
      {
        offset: 0,
        bytes: ascii('GIF89a'),
        description: 'GIF89a 文件头',
      },
    ],
  },
  {
    id: 'webp',
    name: 'WebP 图像',
    extensions: ['webp'],
    mimeType: 'image/webp',
    signatures: [
      {
        offset: 0,
        bytes: ascii('RIFF'),
        description: 'RIFF 容器标记',
        also: [
          {
            offset: 8,
            bytes: ascii('WEBP'),
            description: 'RIFF 类型为 WEBP',
          },
        ],
      },
    ],
  },
  {
    id: 'pdf',
    name: 'PDF 文档',
    extensions: ['pdf'],
    mimeType: 'application/pdf',
    signatures: [
      {
        offset: 0,
        bytes: ascii('%PDF'),
        description: 'PDF 文件头 %PDF',
      },
    ],
  },
  {
    id: 'zip',
    name: 'ZIP 及其派生容器',
    extensions: ['zip', 'jar', 'apk', 'docx', 'xlsx', 'pptx', 'epub'],
    mimeType: 'application/zip',
    signatures: [
      {
        offset: 0,
        bytes: [0x50, 0x4b, 0x03, 0x04],
        description: 'ZIP 本地文件头签名 PK\\x03\\x04',
      },
      {
        offset: 0,
        bytes: [0x50, 0x4b, 0x05, 0x06],
        description: '空 ZIP 的中央目录结束签名 PK\\x05\\x06',
      },
      {
        offset: 0,
        bytes: [0x50, 0x4b, 0x07, 0x08],
        description: 'ZIP 数据描述符签名 PK\\x07\\x08',
      },
    ],
    note: 'ZIP 文件头也可能来自 JAR、APK、EPUB，或 DOCX/XLSX/PPTX 等 Office Open XML 容器；仅凭此头部不能确定内部具体格式。',
  },
  {
    id: 'gzip',
    name: 'GZIP 压缩数据',
    extensions: ['gz'],
    mimeType: 'application/gzip',
    signatures: [
      {
        offset: 0,
        bytes: [0x1f, 0x8b],
        description: 'GZIP 魔数 1F 8B',
      },
    ],
  },
  {
    id: '7z',
    name: '7-Zip 压缩包',
    extensions: ['7z'],
    mimeType: 'application/x-7z-compressed',
    signatures: [
      {
        offset: 0,
        bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
        description: '7z 标准文件头签名',
      },
    ],
  },
  {
    id: 'rar',
    name: 'RAR 压缩包',
    extensions: ['rar'],
    mimeType: 'application/x-rar-compressed',
    signatures: [
      {
        offset: 0,
        bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00],
        description: 'RAR 4.x 签名',
      },
      {
        offset: 0,
        bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00],
        description: 'RAR 5.x 签名',
      },
    ],
  },
  {
    id: 'elf',
    name: 'ELF 可执行文件 / 目标文件',
    extensions: ['elf', 'so', 'o'],
    mimeType: 'application/x-elf',
    signatures: [
      {
        offset: 0,
        bytes: [0x7f, 0x45, 0x4c, 0x46],
        description: 'ELF 魔数 7F 45 4C 46（\\x7fELF）',
      },
    ],
  },
  {
    id: 'mp3',
    name: 'MP3 / MPEG 音频',
    extensions: ['mp3'],
    mimeType: 'audio/mpeg',
    signatures: [
      {
        offset: 0,
        bytes: ascii('ID3'),
        description: 'ID3 元数据标签头',
      },
      {
        offset: 0,
        bytes: [0xff, 0xe0],
        mask: [0xff, 0xe0],
        description: 'MPEG 音频帧同步头（11 位同步位）',
      },
    ],
    note: '帧同步只提供候选线索，单凭两个字节不能排除误匹配；ID3 头与音频帧也可能同时出现。',
  },
  {
    id: 'mp4',
    name: 'MP4 / ISO-BMFF 媒体容器',
    extensions: ['mp4', 'm4v', 'm4a', 'mov'],
    mimeType: 'video/mp4',
    signatures: [
      {
        offset: 4,
        bytes: ascii('ftyp'),
        description: '偏移 4 处的 ISO-BMFF 盒类型 ftyp',
      },
    ],
    note: 'ftyp 只能确认 ISO-BMFF 同族容器，不能单独区分 MP4、MOV、M4A 等具体封装或编码。',
  },
  {
    id: 'wav',
    name: 'WAV 音频',
    extensions: ['wav'],
    mimeType: 'audio/wav',
    signatures: [
      {
        offset: 0,
        bytes: ascii('RIFF'),
        description: 'RIFF 容器标记',
        also: [
          {
            offset: 8,
            bytes: ascii('WAVE'),
            description: 'RIFF 类型为 WAVE',
          },
        ],
      },
    ],
  },
  {
    id: 'sqlite',
    name: 'SQLite 数据库',
    extensions: ['sqlite', 'sqlite3', 'db'],
    mimeType: 'application/x-sqlite3',
    signatures: [
      {
        offset: 0,
        bytes: [...ascii('SQLite format 3'), 0x00],
        description: 'SQLite 数据库头 SQLite format 3 及终止空字节',
      },
    ],
  },
];
