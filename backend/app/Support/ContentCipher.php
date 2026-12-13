<?php

namespace App\Support;

use Illuminate\Support\Facades\File;
use RuntimeException;
use Throwable;

/**
 * libsodium secretstream in 64 KiB chunks, with a key derived from APP_KEY.
 */
final class ContentCipher
{
    private const CHUNK_BYTES = 65536;

    private const MESSAGE = SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_MESSAGE;

    private const FINAL = SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL;

    public function encrypt(string $source, string $target): void
    {
        File::ensureDirectoryExists(dirname($target));
        $input = self::open($source, 'rb');
        $output = self::open($target, 'wb');

        try {
            [$state, $header] = sodium_crypto_secretstream_xchacha20poly1305_init_push(self::key((string) config('app.key')));
            fwrite($output, $header);

            do {
                $chunk = (string) fread($input, self::CHUNK_BYTES);
                $tag = feof($input) ? self::FINAL : self::MESSAGE;
                fwrite($output, sodium_crypto_secretstream_xchacha20poly1305_push($state, $chunk, '', $tag));
            } while ($tag === self::MESSAGE);
        } catch (Throwable $exception) {
            fclose($output);
            unlink($target);

            throw $exception;
        } finally {
            fclose($input);
        }

        fclose($output);
    }

    private static function key(string $appKey): string
    {
        $key = str_starts_with($appKey, 'base64:') ? base64_decode(substr($appKey, 7)) : $appKey;

        return sodium_crypto_kdf_derive_from_key(SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_KEYBYTES, 1, 'contents', $key);
    }

    /**
     * @return resource
     */
    private static function open(string $path, string $mode)
    {
        return fopen($path, $mode) ?: throw new RuntimeException("Cannot open {$path}.");
    }
}
