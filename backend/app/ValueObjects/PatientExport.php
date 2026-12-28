<?php

namespace App\ValueObjects;

use InvalidArgumentException;
use JsonException;
use stdClass;

/**
 * The mobile v1 report is presentation data. Its labels and values are localized,
 * and its rows contain no stable patient or medical record identifiers.
 */
final readonly class PatientExport
{
    private const FIELDS = [
        'medicalProfile' => [],
        'profile' => ['kLevel'],
        'conditions' => ['name'],
        'medications' => ['name', 'usage'],
        'prostheses' => [],
        'prosthesis' => ['name', 'side', 'limbType', 'amputationLevel', 'description', 'startedAt', 'replacementDate'],
        'components' => ['brandModel', 'category', 'isFinal', 'isHistorical', 'assemblyDate', 'warrantyEndDate', 'expectedExchangeDate', 'description'],
        'incidents' => ['component', 'type', 'intensity', 'activity', 'description', 'occurredAt'],
    ];

    private const CHILDREN = [
        'medicalProfile' => ['profile', 'conditions', 'medications'],
        'prostheses' => ['prosthesis'],
        'prosthesis' => ['components', 'incidents'],
    ];

    public function __construct(public array $document) {}

    /** @throws InvalidArgumentException */
    public static function fromJson(string $source): self
    {
        try {
            $decoded = json_decode(str_starts_with($source, "\xEF\xBB\xBF") ? substr($source, 3) : $source, false, 32, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw new InvalidArgumentException('Malformed patient report.');
        }

        $report = self::object($decoded);
        self::require(self::hasKeys($report, ['schemaVersion', 'source', 'title', 'patient', 'metadata', 'sections'])
            && $report['schemaVersion'] === 1 && $report['source'] === 'my-prosthetic-app');
        $patient = self::record($report['patient'], ['name']);
        $metadata = self::record($report['metadata'], ['generatedAt', 'dateRange']);
        self::require(count($metadata) === 2);
        $sections = self::sections($report['sections'], ['medicalProfile', 'prostheses']);
        self::require($sections !== []);

        return new self([
            'schemaVersion' => 1,
            'source' => 'my-prosthetic-app',
            'title' => self::text($report['title']),
            'patient' => $patient,
            'metadata' => $metadata,
            'sections' => $sections,
        ]);
    }

    public function digest(): string
    {
        $document = $this->document;
        $document['metadata'] = array_values(array_filter($document['metadata'], fn (array $field): bool => $field['key'] !== 'generatedAt'));

        return hash('sha256', json_encode($document, JSON_THROW_ON_ERROR));
    }

    public function name(): string
    {
        return mb_substr(trim($this->values($this->document['patient'])['name'] ?? ''), 0, 255);
    }

    public function medicalProfile(): ?array
    {
        $profile = collect($this->document['sections'])->firstWhere('key', 'medicalProfile');
        if ($profile === null) {
            return null;
        }

        $sections = collect($profile['sections'] ?? [])->keyBy('key');
        $level = $this->values($sections->get('profile')['records'][0] ?? []);
        $conditions = $sections->get('conditions')['records'] ?? [];
        $medications = $sections->get('medications')['records'] ?? [];

        return [
            'k_level' => $level['kLevel'] ?? null,
            'conditions' => $this->items($conditions),
            'medications' => $this->items($medications),
        ];
    }

    public function prostheses(): array
    {
        $section = collect($this->document['sections'])->firstWhere('key', 'prostheses');

        return array_map(function (array $entry, int $index): array {
            $fields = $this->values($entry['records'][0] ?? []);

            return [
                'id' => $index,
                'name' => $fields['name'] ?? null,
                'amputation_label' => implode(' — ', array_filter([
                    trim(($fields['side'] ?? '').' '.($fields['limbType'] ?? '')),
                    $fields['amputationLevel'] ?? '',
                ])),
            ];
        }, $section['sections'] ?? [], array_keys($section['sections'] ?? []));
    }

    private function items(array $records): array
    {
        return array_values(array_filter(array_map(
            function (array $record, int $index): ?array {
                $fields = $this->values($record);

                return isset($fields['name']) ? ['id' => $index, ...$fields] : null;
            },
            $records,
            array_keys($records),
        )));
    }

    private function values(array $fields): array
    {
        $values = [];
        foreach ($fields as $field) {
            $values[$field['key']] = (string) $field['value'];
        }

        return $values;
    }

    private static function sections(mixed $value, array $allowed): array
    {
        self::require(is_array($value) && array_is_list($value) && count($value) <= 100);
        $sections = [];
        $seen = [];
        foreach ($value as $item) {
            $section = self::object($item);
            self::require(self::hasKeys($section, ['key', 'label', 'noRows', 'records'], ['sections']));
            $key = $section['key'];
            self::require(in_array($key, $allowed, true) && ($key === 'prosthesis' || ! isset($seen[$key])));
            $seen[$key] = true;
            $records = $section['records'];
            self::require(is_array($records) && array_is_list($records) && count($records) <= 10000);
            self::require(! in_array($key, ['profile', 'prosthesis'], true) || count($records) <= 1);
            self::require(self::FIELDS[$key] !== [] || $records === []);
            $result = [
                'key' => $key,
                'label' => self::text($section['label']),
                'noRows' => self::text($section['noRows']),
                'records' => array_map(fn (mixed $record): array => self::record($record, self::FIELDS[$key]), $records),
            ];
            if (array_key_exists('sections', $section)) {
                $result['sections'] = self::sections($section['sections'], self::CHILDREN[$key] ?? []);
            }
            if ($key === 'medicalProfile') {
                self::require(count($result['sections'] ?? []) === 3);
            }
            if ($key === 'prostheses') {
                self::require(($result['sections'] ?? []) !== []);
            }
            $sections[] = $result;
        }

        return $sections;
    }

    private static function record(mixed $value, array $allowed): array
    {
        self::require(is_array($value) && array_is_list($value) && count($value) <= count($allowed));
        $fields = [];
        foreach ($value as $item) {
            $field = self::object($item);
            self::require(self::hasKeys($field, ['key', 'label', 'value']));
            $key = $field['key'];
            self::require(in_array($key, $allowed, true) && ! isset($fields[$key]));
            $fields[$key] = ['key' => $key, 'label' => self::text($field['label']), 'value' => self::text($field['value'])];
        }
        ksort($fields);

        return array_values($fields);
    }

    private static function text(mixed $value): string
    {
        self::require(is_string($value) && strlen($value) <= 200000 && mb_strlen($value) <= 50000 && ! str_contains($value, "\0"));

        return $value;
    }

    private static function hasKeys(array $object, array $required, array $optional = []): bool
    {
        return array_diff($required, array_keys($object)) === []
            && array_diff(array_keys($object), [...$required, ...$optional]) === [];
    }

    private static function object(mixed $value): array
    {
        if (! $value instanceof stdClass) {
            throw new InvalidArgumentException('Invalid patient report object.');
        }

        return get_object_vars($value);
    }

    private static function require(bool $valid): void
    {
        if (! $valid) {
            throw new InvalidArgumentException('Invalid patient report structure.');
        }
    }
}
