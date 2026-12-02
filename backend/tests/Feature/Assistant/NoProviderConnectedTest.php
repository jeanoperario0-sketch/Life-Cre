<?php

/*
 * Phase 12 guard (G-1). The AI assistant is a proposal only (ADR-0023, Proposed;
 * docs/architecture/12-ai-assistant-proposal.md). Until the owner approves a provider,
 * use cases, data categories, retention and consent, no AI SDK or provider config may exist.
 * Changing this test means implementation has started: ADR-0023 must be accepted first.
 */

const AI_PACKAGE_PATTERN = '/anthropic|openai|gemini|generative-?ai|mistral|cohere|ollama|prism-php|langchain|llm/i';

it('installs no AI provider SDK while ADR-0023 is proposed', function () {
    $lock = json_decode(file_get_contents(base_path('composer.lock')), true, flags: JSON_THROW_ON_ERROR);
    $names = collect([...$lock['packages'], ...$lock['packages-dev']])->pluck('name');

    expect($names->filter(fn (string $name) => preg_match(AI_PACKAGE_PATTERN, $name))->values()->all())->toBe([]);
});

it('has no AI provider configuration while ADR-0023 is proposed', function () {
    expect(config('lifeos.ai'))->toBeNull()
        ->and(collect(config('services'))->keys()->filter(fn (string $key) => preg_match(AI_PACKAGE_PATTERN, $key))->values()->all())->toBe([])
        ->and(file_get_contents(base_path('.env.example')))->not->toMatch('/ANTHROPIC|OPENAI|GEMINI|MISTRAL|COHERE|LIFEOS_AI/i');
});
