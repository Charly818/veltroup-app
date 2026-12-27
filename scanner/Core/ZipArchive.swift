import Foundation
import zlib

/// Minimal ZIP support without compression. USDZ is by definition a ZIP with stored
/// (uncompressed) entries, and textures do not shrink further anyway.
enum ZipArchive {
    enum Failure: Error { case notAZip, compressedEntry(String) }

    static func read(_ data: Data) throws -> [String: Data] {
        let bytes = [UInt8](data)
        func u16(_ i: Int) -> Int { Int(bytes[i]) | Int(bytes[i + 1]) << 8 }
        func u32(_ i: Int) -> Int { u16(i) | u16(i + 2) << 16 }

        // End-of-central-directory record: search backwards, it may be followed by a comment.
        guard bytes.count >= 22 else { throw Failure.notAZip }
        var end = bytes.count - 22
        while end >= 0, u32(end) != 0x0605_4b50 { end -= 1 }
        guard end >= 0 else { throw Failure.notAZip }

        var entries: [String: Data] = [:]
        var p = u32(end + 16)
        for _ in 0..<u16(end + 10) {
            guard p + 46 <= bytes.count, u32(p) == 0x0201_4b50 else { throw Failure.notAZip }
            let method = u16(p + 10), size = u32(p + 24), nameLength = u16(p + 28)
            let local = u32(p + 42)
            guard p + 46 + nameLength <= bytes.count else { throw Failure.notAZip }
            let name = String(decoding: bytes[(p + 46)..<(p + 46 + nameLength)], as: UTF8.self)
            guard method == 0 else { throw Failure.compressedEntry(name) }
            guard local + 30 <= bytes.count else { throw Failure.notAZip }
            let start = local + 30 + u16(local + 26) + u16(local + 28)
            guard start + size <= bytes.count else { throw Failure.notAZip }
            entries[name] = Data(bytes[start..<(start + size)])
            p += 46 + nameLength + u16(p + 30) + u16(p + 32)
        }
        return entries
    }

    /// - Parameter alignment: USDZ wants file contents to start at multiples of 64 bytes.
    static func write(_ files: [(name: String, data: Data)], alignment: Int = 1) -> Data {
        var out = Data(), directory = Data()
        for file in files {
            let name = Data(file.name.utf8)
            let crc = UInt32(file.data.withUnsafeBytes {
                crc32(0, $0.bindMemory(to: Bytef.self).baseAddress, uInt($0.count))
            })
            // Shared by the local header and the central directory.
            var common = Data()
            common.append(le: UInt16(20))          // version needed
            common.append(le: UInt16(0x0800))      // UTF-8 names
            common.append(le: UInt16(0))           // stored
            common.append(le: UInt16(0))           // time
            common.append(le: UInt16(0x21))        // date: 1980-01-01
            common.append(le: crc)
            common.append(le: UInt32(file.data.count))
            common.append(le: UInt32(file.data.count))
            common.append(le: UInt16(name.count))

            let offset = UInt32(out.count)
            out.append(le: UInt32(0x0403_4b50))
            out.append(common)
            // The padding is an "extra field": two bytes of id, two of length, zeros.
            var padding = (alignment - (out.count + 2 + name.count) % alignment) % alignment
            if padding > 0, padding < 4 { padding += alignment }
            out.append(le: UInt16(padding))
            out.append(name)
            if padding > 0 {
                out.append(le: UInt16(0x1986))
                out.append(le: UInt16(padding - 4))
                out.append(Data(count: padding - 4))
            }
            out.append(file.data)

            directory.append(le: UInt32(0x0201_4b50))
            directory.append(le: UInt16(20))       // version made by
            directory.append(common)
            directory.append(le: UInt16(0))        // extra field length
            directory.append(le: UInt16(0))        // comment length
            directory.append(le: UInt16(0))        // disk
            directory.append(le: UInt16(0))        // internal attributes
            directory.append(le: UInt32(0))        // external attributes
            directory.append(le: offset)
            directory.append(name)
        }
        let directoryOffset = UInt32(out.count)
        out.append(directory)
        out.append(le: UInt32(0x0605_4b50))
        out.append(le: UInt16(0))
        out.append(le: UInt16(0))
        out.append(le: UInt16(files.count))
        out.append(le: UInt16(files.count))
        out.append(le: UInt32(directory.count))
        out.append(le: directoryOffset)
        out.append(le: UInt16(0))
        return out
    }
}

extension Data {
    mutating func append<T: FixedWidthInteger>(le value: T) {
        Swift.withUnsafeBytes(of: value.littleEndian) { append(contentsOf: $0) }
    }

    mutating func append(le value: Float) { append(le: value.bitPattern) }
}
