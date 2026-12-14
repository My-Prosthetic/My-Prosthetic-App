<?php

namespace Database\Factories;

use App\Enums\AttachmentCategory;
use App\Enums\AttachmentKind;
use App\Models\Attachment;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Attachment>
 */
class AttachmentFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'kind' => AttachmentKind::FILE,
            'name' => fake()->words(3, true),
            'extension' => '.jpg',
            'category' => AttachmentCategory::IMAGE,
            'mime_type' => 'image/jpeg',
            'size' => fake()->numberBetween(20_000, 5_000_000),
        ];
    }

    public function folder(): static
    {
        return $this->state([
            'kind' => AttachmentKind::FOLDER,
            'extension' => null,
            'category' => null,
            'mime_type' => null,
            'size' => null,
        ]);
    }
}
