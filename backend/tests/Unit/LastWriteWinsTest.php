<?php

namespace Tests\Unit;

use App\Sync\LastWriteWins;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class LastWriteWinsTest extends TestCase
{
    private const NOW = '2026-11-30 12:00:00.000';

    /**
     * @return array<string, array{string|null, string, string|null}>
     */
    public static function conflicts(): array
    {
        return [
            'unknown record' => [null, '2026-11-30 10:00:00.000', '2026-11-30 10:00:00.000'],
            'device later' => ['2026-11-30 10:00:00.000', '2026-11-30 11:00:00.000', '2026-11-30 11:00:00.000'],
            'device stale' => ['2026-11-30 11:00:00.000', '2026-11-30 10:00:00.000', null],
            'equal, a retry' => ['2026-11-30 10:00:00.000', '2026-11-30 10:00:00.000', null],
            'device later by 1 ms' => ['2026-11-30 10:00:00.300', '2026-11-30 10:00:00.301', '2026-11-30 10:00:00.301'],
            'device earlier by 1 ms' => ['2026-11-30 10:00:00.301', '2026-11-30 10:00:00.300', null],
            'device in the future' => ['2026-11-30 10:00:00.000', '2027-11-30 10:00:00.000', self::NOW],
            'device in the future, cloud at now' => [self::NOW, '2027-11-30 10:00:00.000', null],
        ];
    }

    #[DataProvider('conflicts')]
    public function test_it_returns_the_time_to_store_or_null_to_keep_the_cloud_version(?string $stored, string $device, ?string $expected): void
    {
        $result = LastWriteWins::timeToStore(
            $stored === null ? null : self::moment($stored),
            self::moment($device),
            self::moment(self::NOW),
        );

        $this->assertSame($expected, $result?->format('Y-m-d H:i:s.v'));
    }

    private static function moment(string $value): CarbonImmutable
    {
        return CarbonImmutable::createFromFormat('Y-m-d H:i:s.v', $value, 'UTC');
    }
}
