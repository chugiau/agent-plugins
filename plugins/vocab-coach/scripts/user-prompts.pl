#!/usr/bin/env perl
use strict;
use warnings;
use File::Glob qw(bsd_glob);
use Getopt::Long;
use JSON::PP;
use POSIX qw(strftime);
use Time::Local qw(timegm);

my $MAX_PROMPT_CHARS = 2000;

sub usage {
    return <<'END';
Usage: user-prompts.pl [--session ID] [--project TEXT] [--days N]

Prints the prompts the user wrote, grouped by session, from local Claude Code
transcripts. Without options it prints every prompt still on disk.

  --session ID    only this session
  --project TEXT  only sessions whose working directory contains TEXT
  --days N        only prompts from the last N days
END
}

GetOptions(
    'session=s' => \my $session,
    'project=s' => \my $project,
    'days=i'    => \my $days,
    'help'      => \my $help,
) or die usage();
if ($help) { print usage(); exit 0 }

binmode STDOUT, ':encoding(UTF-8)';
utf8::decode($project) if defined $project;

sub epoch {
    my ($y, $mo, $d, $h, $mi, $s) = ($_[0] // '') =~ /^(\d+)-(\d+)-(\d+)T(\d+):(\d+):(\d+)/ or return;
    return timegm($s, $mi, $h, $d, $mo - 1, $y);
}

sub in_project {
    my ($cwd) = @_;
    return 1 unless defined $project;
    my ($path, $wanted) = map { s{\\}{/}gr } lc($cwd // ''), lc $project;
    return index($path, $wanted) >= 0;
}

# A message sent while Claude is working is stored as an attachment.
sub prompt_record {
    my ($line) = @_;
    my $type = $line->{type} // '';
    return { %$line, content => $line->{message}{content} } if $type eq 'user';
    my $attachment = $line->{attachment};
    return if $type ne 'attachment' || ($attachment->{type} // '') ne 'queued_command';
    return { %$line, %$attachment, content => $attachment->{prompt} };
}

sub written_text {
    my ($line) = @_;
    return if ($line->{origin}{kind} // '') ne 'human';
    # Text that Claude proposed and the user accepted is not the user's wording.
    return if ($line->{promptSource} // '') eq 'suggestion_accepted';

    my $content = $line->{content} // '';
    my $text = ref $content
        ? join "\n", map { $_->{text} } grep { ($_->{type} // '') eq 'text' } @$content
        : $content;
    if ($text =~ /<command-name>/) {
        ($text) = $text =~ m{<command-args>(.*?)</command-args>}s;
    }
    $text //= '';
    $text =~ s{<system-reminder>.*?</system-reminder>}{}gs;
    $text =~ s/^\s+|\s+$//g;
    return $text;
}

my $config = $ENV{CLAUDE_CONFIG_DIR} || "$ENV{HOME}/.claude";
$config =~ s{\\}{/}g;
my $since = defined $days ? time - $days * 86400 : 0;
my $json  = JSON::PP->new->utf8;
my (%seen, %sessions);

for my $path (bsd_glob("$config/projects/*/*.jsonl")) {
    open my $fh, '<', $path or do { warn "skipped $path: $!\n"; next };
    while (my $raw = <$fh>) {
        next unless $raw =~ /"kind":"human"/;
        my $line = prompt_record(eval { $json->decode($raw) } // next) // next;
        next if defined $session && ($line->{sessionId} // '') ne $session;
        next unless in_project($line->{cwd});
        my $at = epoch($line->{timestamp}) // next;
        next if $at < $since;
        my $text = written_text($line);
        next unless length($text // '');
        # Resumed and forked sessions repeat earlier lines with the same uuid.
        next if $seen{ $line->{uuid} // "$path:$." }++;
        push @{ $sessions{ $line->{sessionId} } }, { at => $at, cwd => $line->{cwd}, text => $text };
    }
}

for my $id (sort { $sessions{$a}[0]{at} <=> $sessions{$b}[0]{at} } keys %sessions) {
    my @prompts = sort { $a->{at} <=> $b->{at} } @{ $sessions{$id} };
    printf "## %s | %s | %s\n\n", strftime('%Y-%m-%d', localtime $prompts[0]{at}), $prompts[0]{cwd} // '', $id;
    for my $prompt (@prompts) {
        my $text = $prompt->{text};
        if (length $text > $MAX_PROMPT_CHARS) {
            $text = substr($text, 0, $MAX_PROMPT_CHARS) . ' [truncated]';
        }
        $text =~ s/\n/\n  /g;
        print "- $text\n";
    }
    print "\n";
}
my $count = 0;
$count += @$_ for values %sessions;
printf "%d prompts in %d sessions\n", $count, scalar keys %sessions;
